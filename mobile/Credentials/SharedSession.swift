import Foundation
import Security

//= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-sharing
//# The iOS targets SHALL use shared Keychain credentials and isolate cached applications by account.
//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-session-isolation
//# The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.
struct SharedSession: Codable, Equatable {
    let owner: UUID
    let accessToken: String

    private static let group = "group.io.offerplus"
    private static let query: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrAccessGroup as String: group,
        kSecAttrService as String: "io.offerplus.extensions",
        kSecAttrAccount as String: "session"
    ]

    private static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

    static func authorized(_ session: Self?, for owner: UUID) -> Self? {
        session?.owner == owner ? session : nil
    }

    static var current: SharedSession? {
        var lookup = query
        lookup[kSecReturnData as String] = true
        var item: CFTypeRef?
        guard SecItemCopyMatching(lookup as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(Self.self, from: data)
    }

    static func replace(with session: SharedSession?) {
        let defaults = defaults
        for key in ["accessToken", "sessionOwner", "anonKey", "supabaseURL", "isSignedIn"] {
            defaults?.removeObject(forKey: key)
        }
        if session == nil || current?.owner != session?.owner {
            defaults?.removeObject(forKey: "activeApplications")
        }
        guard let session, let data = try? JSONEncoder().encode(session) else {
            SecItemDelete(query as CFDictionary)
            return
        }
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        let result = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if result == errSecItemNotFound {
            SecItemAdd(query.merging(attributes) { _, new in new } as CFDictionary, nil)
        } else if result != errSecSuccess {
            SecItemDelete(query as CFDictionary)
        }
    }

    struct Snapshot: Codable {
        let owner: UUID
        let rows: Data

        func data(for account: UUID?) -> Data? { owner == account ? rows : nil }
    }

    static func cache(_ rows: Data, owner: UUID) {
        guard current?.owner == owner,
              let data = try? JSONEncoder().encode(Snapshot(owner: owner, rows: rows)) else { return }
        defaults?.set(data, forKey: "activeApplications")
    }

    var cachedRows: Data? {
        guard Self.current == self, let data = Self.defaults?.data(forKey: "activeApplications") else { return nil }
        return (try? JSONDecoder().decode(Snapshot.self, from: data))?.data(for: owner)
    }
}
