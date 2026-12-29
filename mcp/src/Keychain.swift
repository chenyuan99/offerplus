import Foundation
import Security

// Called only over private pipes. Never accept a secret in argv or print
// credentials on a terminal. No insecure fallback on locked/unavailable stores.
guard CommandLine.arguments.count == 3, isatty(STDOUT_FILENO) == 0 else { exit(1) }
let query: [String: Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "OfferPlus Local MCP",
    kSecAttrAccount as String: CommandLine.arguments[2],
    kSecAttrSynchronizable as String: false
]
var status: OSStatus
switch CommandLine.arguments[1] {
case "read":
    var read = query
    read[kSecReturnData as String] = true
    var result: CFTypeRef?
    status = SecItemCopyMatching(read as CFDictionary, &result)
    if status == errSecSuccess, let bytes = result as? Data {
        FileHandle.standardOutput.write(bytes)
    }
case "add":
    var item = query
    item[kSecValueData as String] = FileHandle.standardInput.readDataToEndOfFile()
    // A locally compiled CLI uses the file-based macOS Keychain (Apple TN3137).
    // Trust no executable implicitly, including this helper. Require the
    // Keychain passphrase for decrypting the item, even when already unlocked.
    let label = "OfferPlus Local MCP" as CFString
    let trusted = [] as CFArray
    var access: SecAccess?
    guard SecAccessCreate(label, trusted, &access) == errSecSuccess,
          let access,
          let entries = SecAccessCopyMatchingACLList(access, kSecACLAuthorizationDecrypt) as? [SecACL],
          !entries.isEmpty else { exit(1) }
    for entry in entries {
        guard SecACLSetContents(entry, trusted, label, .requirePassphase) == errSecSuccess else { exit(1) }
    }
    item[kSecAttrAccess as String] = access
    status = SecItemAdd(item as CFDictionary, nil)
case "remove":
    status = SecItemDelete(query as CFDictionary)
default:
    exit(1)
}
if status == errSecItemNotFound { exit(2) }
exit(status == errSecSuccess ? 0 : 1)
