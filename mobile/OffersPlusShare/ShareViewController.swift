import SwiftUI
import UniformTypeIdentifiers

@objc(ShareViewController)
final class ShareViewController: UIViewController {

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        let initialAccount = account
        Task { [self] in
            let link = await sharedLink(providers)
            let form = SaveRoleView(owner: initialAccount == account ? initialAccount : nil, cancel: { [weak self] in
                self?.extensionContext?.cancelRequest(withError: CocoaError(.userCancelled))
            }, save: { [weak self] listing in
                guard let self else { throw CancellationError() }
                return try await self.submit(listing)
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

    private var account: UUID? {
        SharedSession.current?.owner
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

    // Reuse the widget's short-lived access token. Refresh credentials stay in the app.
    private func submit(_ listing: Listing) async throws -> ListingReceipt {
        guard let session = SharedSession.authorized(SharedSession.current, for: listing.expectedOwner) else {
            throw URLError(.userAuthenticationRequired)
        }
        var request = URLRequest(url: Config.supabaseURL.appendingPathComponent("rest/v1/rpc/tailor_listing"))
        request.httpMethod = "POST"
        request.timeoutInterval = 20
        request.setValue("Bearer " + session.accessToken, forHTTPHeaderField: "Authorization")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(listing)
        guard SharedSession.current == session else { throw URLError(.userAuthenticationRequired) }
        let (data, response) = try await URLSession.shared.data(for: request)
        guard SharedSession.current == session else { throw URLError(.userAuthenticationRequired) }
        guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        return try JSONDecoder().decode(ListingReceipt.self, from: data)
    }
}
