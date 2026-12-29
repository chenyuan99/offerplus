import Foundation
import Security

// A locally built CLI lacks the provisioned app bundle required by the data
// protection Keychain (Apple TN3137). Use the file-based Keychain throughout.
let service = "OfferPlus Local MCP"

func requireSuccess(_ status: OSStatus) {
    guard status == errSecSuccess else { exit(1) }
}

func decryptRules(_ access: SecAccess) -> [SecACL] {
    guard let rules = SecAccessCopyMatchingACLList(access, kSecACLAuthorizationDecrypt) as? [SecACL],
          !rules.isEmpty else { exit(1) }
    return rules
}

func passwordAccess() -> SecAccess {
    let trusted = [] as CFArray
    var access: SecAccess?
    requireSuccess(SecAccessCreate(service as CFString, trusted, &access))
    guard let access else { exit(1) }
    for rule in decryptRules(access) {
        requireSuccess(SecACLSetContents(rule, trusted, service as CFString, .requirePassphase))
    }
    verifyAccess(access)
    return access
}

func add(_ account: String, secret: Data) {
    // Pass the ACL at creation. Never write a credential with default access,
    // even briefly. Attribute buffers must live through the create call.
    let name = NSMutableData(data: Data(service.utf8))
    let origin = NSMutableData(data: Data(account.utf8))
    let access = passwordAccess()
    withExtendedLifetime((name, origin)) {
        var fields = [
            SecKeychainAttribute(
                tag: SecItemAttr.serviceItemAttr.rawValue, length: UInt32(name.length), data: name.mutableBytes
            ),
            SecKeychainAttribute(
                tag: SecItemAttr.accountItemAttr.rawValue, length: UInt32(origin.length), data: origin.mutableBytes
            )
        ]
        fields.withUnsafeMutableBufferPointer { buffer in
            var list = SecKeychainAttributeList(count: UInt32(buffer.count), attr: buffer.baseAddress)
            secret.withUnsafeBytes { bytes in
                requireSuccess(SecKeychainItemCreateFromContent(
                    .genericPasswordItemClass, &list, UInt32(bytes.count), bytes.baseAddress,
                    nil, access, nil
                ))
            }
        }
    }
}

func find(_ account: String) -> SecKeychainItem {
    var item: SecKeychainItem?
    let status = SecKeychainFindGenericPassword(
        nil, UInt32(service.utf8.count), service, UInt32(account.utf8.count), account, nil, nil, &item
    )
    if status == errSecItemNotFound { exit(2) }
    requireSuccess(status)
    guard let item else { exit(1) }
    return item
}

func read(_ item: SecKeychainItem) {
    // Refuse older items and permanent grants before requesting any bytes.
    var access: SecAccess?
    requireSuccess(SecKeychainItemCopyAccess(item, &access))
    guard let access else { exit(1) }
    verifyAccess(access)
    var length: UInt32 = 0
    var bytes: UnsafeMutableRawPointer?
    requireSuccess(SecKeychainItemCopyAttributesAndData(item, nil, nil, nil, &length, &bytes))
    guard let bytes else { exit(1) }
    defer { SecKeychainItemFreeAttributesAndData(nil, bytes) }
    FileHandle.standardOutput.write(Data(bytes: bytes, count: Int(length)))
}

func verifyAccess(_ access: SecAccess) {
    for rule in decryptRules(access) {
        var trusted: CFArray?
        var label: CFString?
        var prompt = SecKeychainPromptSelector()
        requireSuccess(SecACLCopyContents(rule, &trusted, &label, &prompt))
        guard let trusted, CFArrayGetCount(trusted) == 0, prompt.contains(.requirePassphase) else { exit(1) }
    }
}

// Credentials travel only over pipes, never in argv or on a terminal.
guard CommandLine.arguments.count == 3, isatty(STDOUT_FILENO) == 0 else { exit(1) }
let account = CommandLine.arguments[2]
switch CommandLine.arguments[1] {
case "read":
    read(find(account))
case "add":
    let secret = FileHandle.standardInput.readDataToEndOfFile()
    guard secret.count == 68 else { exit(1) }
    add(account, secret: secret)
case "remove":
    requireSuccess(SecKeychainItemDelete(find(account)))
default:
    exit(1)
}
