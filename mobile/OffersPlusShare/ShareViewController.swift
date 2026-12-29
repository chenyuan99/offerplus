import Foundation

#if os(iOS)
import SwiftUI
import UniformTypeIdentifiers

@objc(ShareViewController)
final class ShareViewController: UIViewController {

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        let attempt = ShareSave(session: SharedSession.current)
        Task { [self] in
            let link = await sharedLink(providers)
            let owner = attempt?.matches(SharedSession.current) == true ? attempt?.owner : nil
            let form = SaveRoleView(owner: owner, cancel: { [weak self] in
                self?.extensionContext?.cancelRequest(withError: CocoaError(.userCancelled))
            }, save: { listing in
                guard let attempt else { throw ShareSaveFailure.session }
                return try await attempt.submit(listing)
            }, finished: { [weak self] in
                self?.extensionContext?.completeRequest(returningItems: nil)
            }, link: link)
            let child = UIHostingController(rootView: form.tint(Color(uiColor: UIColor { traits in
                traits.userInterfaceStyle == .dark ? UIColor(red: 1, green: 0.62, blue: 0.73, alpha: 1)
                    : UIColor(red: 0.525, green: 0.122, blue: 0.255, alpha: 1)
            })))
            addChild(child)
            child.view.frame = view.bounds
            child.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(child.view)
            child.didMove(toParent: self)
        }
    }

    private func sharedLink(_ providers: [NSItemProvider]) async -> String {
        for type in [UTType.url, .plainText] {
            for provider in providers where provider.hasItemConformingToTypeIdentifier(type.identifier) {
                guard let item = try? await provider.loadItem(forTypeIdentifier: type.identifier, options: nil) else { continue }
                if let url = item as? URL, !url.isFileURL { return url.absoluteString }
                if let text = item as? String,
                   let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue),
                   let url = detector.firstMatch(in: text, range: NSRange(text.startIndex..., in: text))?.url {
                    return url.absoluteString
                }
            }
        }
        return ""
    }
}
#endif

//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-session-isolation
//# The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.
@MainActor
final class ShareSave {
    // Only correlate the app's Keychain session. Supabase authenticates the
    // bearer and checks expected_owner. A fresh login gets a new session_id.
    private struct Claims: Decodable {
        let sub: UUID
        let sessionId: UUID
        let exp: TimeInterval
    }

    let owner: UUID
    private let sessionID: UUID
    private var submitted = false

    init?(session: SharedSession?) {
        guard let session, let claims = Self.claims(session) else { return nil }
        owner = session.owner
        sessionID = claims.sessionId
    }

    private static func claims(_ session: SharedSession) -> Claims? {
        let parts = session.accessToken.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 3, !parts.contains(where: { $0.isEmpty }) else { return nil }
        var payload = parts[1].replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        payload += String(repeating: "=", count: (4 - payload.utf8.count % 4) % 4)
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        guard let data = Data(base64Encoded: payload),
              let claims = try? decoder.decode(Claims.self, from: data),
              claims.sub == session.owner, claims.exp > Date().timeIntervalSince1970 else { return nil }
        return claims
    }

    func matches(_ session: SharedSession?) -> Bool {
        guard let session, session.owner == owner else { return false }
        return Self.claims(session)?.sessionId == sessionID
    }

    //= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-saved-roles
    //# The app and Share Extension SHALL require review of an HTTPS listing and save it to the signed-in account without applying.
    func submit(
        _ listing: Listing,
        current: () -> SharedSession? = { SharedSession.current },
        send: (URLRequest) async throws -> (Data, URLResponse) = { try await URLSession.shared.data(for: $0) }
    ) async throws -> ListingReceipt {
        var request = URLRequest(url: Config.supabaseURL.appendingPathComponent("rest/v1/rpc/tailor_listing"))
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(listing)

        guard !submitted, let session = SharedSession.authorized(current(), for: listing.expectedOwner),
              matches(session) else { throw ShareSaveFailure.session }
        submitted = true
        request.setValue("Bearer " + session.accessToken, forHTTPHeaderField: "Authorization")
        let result = try? await send(request)
        guard matches(current()) else { throw ShareSaveFailure.session }
        guard let (data, response) = result, let http = response as? HTTPURLResponse else {
            throw ShareSaveFailure.unconfirmed
        }
        if [401, 403].contains(http.statusCode) { throw ShareSaveFailure.denied }
        guard (200...299).contains(http.statusCode),
              let receipt = try? JSONDecoder().decode(ListingReceipt.self, from: data) else {
            throw ShareSaveFailure.unconfirmed
        }
        switch (receipt.savedJobId, receipt.applicationId) {
        case (.some, nil): return receipt
        case (nil, let id?) where id > 0: return receipt
        default: throw ShareSaveFailure.unconfirmed
        }
    }
}
