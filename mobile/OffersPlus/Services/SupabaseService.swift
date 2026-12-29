import Combine
import Foundation
import AuthenticationServices
import Supabase
import WidgetKit

//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-session-isolation
//# The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.
// Supabase publishes after persisting. Reject late refresh writes at the storage boundary,
// including when a sign-out or a different login has already replaced the stored account.
final class AccountStorage: AuthLocalStorage, @unchecked Sendable {
    @TaskLocal static var attempt: UUID?
    private let keychain: any AuthLocalStorage
    private let lock = NSLock()
    private var login: (id: UUID, method: LoginMethod)?

    init(keychain: any AuthLocalStorage) { self.keychain = keychain }

    @MainActor
    func authorizing(_ method: LoginMethod, action: @MainActor () async throws -> Void) async throws {
        let id = UUID()
        lock.withLock { login = (id, method) }
        defer { invalidate() }
        try await Self.$attempt.withValue(id) { try await action() }
    }

    func invalidate() {
        lock.withLock { login = nil }
    }

    func store(key: String, value: Data) throws {
        lock.lock()
        defer { lock.unlock() }
        if let session = try? JSONDecoder().decode(Session.self, from: value) {
            try validate(session, key: key)
        }
        try keychain.store(key: key, value: value)
    }

    private func validate(_ session: Session, key: String) throws {
        // KeychainLocalStorage throws for a missing item on the first sign-in.
        let current = try? keychain.retrieve(key: key)
        guard let attempt = Self.attempt else {
            // Allow SDK format migrations of existing records. Never recreate a deleted session.
            guard let current else { throw URLError(.userAuthenticationRequired) }
            if let stored = try? JSONDecoder().decode(Session.self, from: current),
               stored.user.id != session.user.id { throw URLError(.userAuthenticationRequired) }
            return
        }
        guard let login, login.id == attempt, !Task.isCancelled, current == nil else {
            throw URLError(.userAuthenticationRequired)
        }
        if let provider = login.method.browserProvider {
            guard session.user.identities?.contains(where: {
                $0.provider == provider.rawValue && $0.userId == session.user.id
            }) == true else { throw URLError(.userAuthenticationRequired) }
        }
    }

    func retrieve(key: String) throws -> Data? { try keychain.retrieve(key: key) }
    func remove(key: String) throws {
        try lock.withLock { try keychain.remove(key: key) }
    }
}

private extension LoginMethod {
    var browserProvider: Provider? {
        switch self {
        case .google: return .google
        case .github: return .github
        case .linkedin: return .linkedinOIDC
        case .apple, .email, .password: return nil
        }
    }
}

#if os(iOS)
let accountStorage = AccountStorage(keychain: KeychainLocalStorage())
let supabase = SupabaseClient(
    supabaseURL: Config.supabaseURL,
    supabaseKey: Config.supabaseAnonKey,
    options: SupabaseClientOptions(
        auth: .init(storage: accountStorage, flowType: .pkce,
                    emitLocalSessionAsInitialSession: true)
    )
)
#endif

// MARK: - Auth State

@MainActor
class AuthState: ObservableObject {
    @Published var owner: UUID?
    var isAuthenticated: Bool { owner != nil }
    @Published var isLoading = true
    @Published var openingLink = false
    @Published var linkError: String?
    @Published var deletionNotice: String?
    @Published private(set) var providers = [String]()
    var sessionOwner: UUID? { supabase.auth.currentUser?.id }
    var email: String? { supabase.auth.currentUser?.email }
    private let defaults: UserDefaults
    private var pendingEmail: PendingEmailLink { PendingEmailLink(defaults: defaults) }
    private var authenticating = false
    private let browser: LoginBrowser
    private let linkedInEnabled: Bool

    init(defaults: UserDefaults = .standard, linkedInEnabled: Bool = LoginProviders.rollout,
         browser: LoginBrowser? = nil) {
        self.defaults = defaults
        self.linkedInEnabled = linkedInEnabled
        self.browser = browser ?? LoginBrowser()
    }

    private func beginLogin() throws {
        guard !authenticating, owner == nil, supabase.auth.currentSession == nil else {
            throw URLError(.userAuthenticationRequired)
        }
        authenticating = true
        pendingEmail.clear()
    }

    func initialize() async {
        for await state in supabase.auth.authStateChanges {
            guard state.session?.accessToken == supabase.auth.currentSession?.accessToken else { continue }
            providers = state.session?.user.identities?.filter { $0.userId == state.session?.user.id }
                .map { $0.provider }.sorted() ?? []
            owner = state.session?.user.id
            if isAuthenticated { pendingEmail.clear() }
            isLoading = false
            syncExtensionSession(session: state.session)
            if state.session == nil {
                TrackerTab.clear(defaults: defaults)
                await CooldownStore.removeReminders()
            } else {
                browser.cancel()
            }
        }
    }

    private func syncExtensionSession(session: Session?) {
        #if os(iOS)
        SharedSession.replace(with: session.map {
            SharedSession(owner: $0.user.id, accessToken: $0.accessToken)
        })
        WidgetCenter.shared.reloadAllTimelines()
        #endif
    }

    func signInWithApple(_ result: Result<ASAuthorization, Error>, nonce: String) async throws {
        guard let credential = try result.get().credential as? ASAuthorizationAppleIDCredential,
              let identity = credential.identityToken,
              let token = String(data: identity, encoding: .utf8) else {
            throw URLError(.userAuthenticationRequired)
        }
        try beginLogin()
        defer { authenticating = false }
        try await accountStorage.authorizing(.apple) {
            try await supabase.auth.signInWithIdToken(
                credentials: .init(provider: .apple, idToken: token, nonce: nonce)
            )
            try verifyLogin()
        }
    }

    func deleteAccount(_ confirmation: DeletionRequest) async throws {
        let session = try await supabase.auth.session
        guard session.user.id == confirmation.owner else { throw RemovalError.reauthenticate }
        let apple = providers.contains("apple")
        var request = URLRequest(url: Config.supabaseURL.appendingPathComponent("functions/v1/delete-account"))
        request.httpMethod = "POST"
        request.setValue("Bearer " + session.accessToken, forHTTPHeaderField: "Authorization")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(confirmation)
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode
        if status == 401 || status == 403 { throw RemovalError.reauthenticate }
        guard status == 200, try JSONDecoder().decode(Receipt.self, from: data).deleted == confirmation.owner
        else { throw RemovalError.incomplete }
        guard owner == confirmation.owner else { return }
        syncExtensionSession(session: nil)
        await CooldownStore.removeReminders()
        if supabase.auth.currentUser?.id == confirmation.owner {
            try? await supabase.auth.signOut(scope: .local)
        }
        deletionNotice = apple ? "Your OfferPlus account was deleted. To remove the Apple connection, open Settings → Apple Account → Sign in with Apple → OfferPlus and choose Delete." : "Your OfferPlus account was deleted."
    }

    private struct Receipt: Decodable { let deleted: UUID }

    func signIn(_ method: LoginMethod, email: String, password: String) async throws {
        try beginLogin()
        defer { authenticating = false }
        try await accountStorage.authorizing(method) {
            switch method {
            case .password:
                try await supabase.auth.signIn(email: email, password: password)
            case .email:
                try await supabase.auth.signInWithOTP(
                    email: email, redirectTo: LoginMethod.emailCallback, shouldCreateUser: false
                )
                pendingEmail.sent()
                return
            case .google, .linkedin, .github:
                try await signInWithProvider(method)
            case .apple:
                throw URLError(.unsupportedURL)
            }
            try verifyLogin()
        }
    }

    private func verifyLogin() throws {
        guard supabase.auth.currentSession != nil else { throw URLError(.userAuthenticationRequired) }
    }

    func openEmailLink(_ url: URL) async {
        guard !authenticating, owner == nil, supabase.auth.currentSession == nil else { return }
        do {
            guard let code = try pendingEmail.consume(url) else { return }
            authenticating = true
            openingLink = true
            defer {
                openingLink = false
                authenticating = false
            }
            try await accountStorage.authorizing(.email) {
                _ = try await supabase.auth.exchangeCodeForSession(authCode: code)
                try verifyLogin()
            }
            linkError = nil
        } catch {
            linkError = "This sign-in link is invalid or expired. Request a new link."
        }
    }

    private func signInWithProvider(_ method: LoginMethod) async throws {
        guard let provider = method.browserProvider, method != .linkedin || linkedInEnabled else {
            throw URLError(.unsupportedURL)
        }
        let url = try supabase.auth.getOAuthSignInURL(
            provider: provider, redirectTo: LoginMethod.callback,
            queryParams: method == .google ? [("prompt", "select_account")] : []
        )
        let code = try await browser.run(url)
        try Task.checkCancellation()
        guard owner == nil, supabase.auth.currentSession == nil else { throw CancellationError() }
        _ = try await supabase.auth.exchangeCodeForSession(authCode: code)
    }

    func signOut() async throws {
        accountStorage.invalidate()
        browser.cancel()
        pendingEmail.clear()
        TrackerTab.clear(defaults: defaults)
        syncExtensionSession(session: nil)
        try await supabase.auth.signOut(scope: .local)
    }
}

@MainActor
protocol LoginSession: AnyObject {
    func start() -> Bool
    func cancel()
}

extension ASWebAuthenticationSession: LoginSession {}

// Keep the browser and continuation together. Only the callback captured by this
// system session can end the attempt, even if a previous session calls back late.
@MainActor
final class LoginBrowser {
    typealias Factory = @MainActor (URL, @escaping ASWebAuthenticationSession.CompletionHandler) -> any LoginSession
    private let makeSession: Factory
    private let duration: Duration
    private var pending = PendingLogin()
    private var session: (any LoginSession)?
    private var timeout: Task<Void, Never>?
    private var completion: CheckedContinuation<String, Error>?
    private var activeID: UUID?

    init(duration: Duration = .seconds(180), makeSession: @escaping Factory = { url, completion in
        let browser = ASWebAuthenticationSession(url: url, callbackURLScheme: LoginMethod.scheme,
                                                 completionHandler: completion)
        #if os(iOS)
        browser.presentationContextProvider = PresentationContextProvider.shared
        #endif
        return browser
    }) {
        self.duration = duration
        self.makeSession = makeSession
    }

    func run(_ url: URL) async throws -> String {
        guard let id = pending.start() else { throw URLError(.cannotLoadFromNetwork) }
        activeID = id
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                completion = continuation
                let browser = makeSession(url) {
                    [weak self] callback, error in
                    Task { @MainActor in self?.finish(id, callback, error) }
                }
                session = browser
                timeout = Task { [weak self, duration] in
                    do { try await Task.sleep(for: duration) } catch { return }
                    self?.finish(id, nil, URLError(.timedOut))
                }
                if !browser.start() { finish(id, nil, URLError(.cannotLoadFromNetwork)) }
            }
        } onCancel: {
            Task { @MainActor in self.finish(id, nil, CancellationError()) }
        }
    }

    func cancel() {
        if let activeID { finish(activeID, nil, CancellationError()) }
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-pending-callback
    //# The app SHALL consume only one exact OAuth code callback for the current system session using explicit provider mapping and PKCE.
    // The system browser can inherit a bare "#" from the previous navigation
    // across a code-only 302. Strip only that delimiter on a bound browser return.
    private func browserCallback(_ url: URL) -> URL {
        guard url.baseURL == nil, url.fragment == "", url.absoluteString.hasSuffix("#") else { return url }
        return URL(string: String(url.absoluteString.dropLast())) ?? url
    }

    private func finish(_ id: UUID, _ url: URL?, _ error: Error?) {
        guard id == activeID, let completion else { return }
        activeID = nil
        self.completion = nil
        timeout?.cancel()
        session?.cancel()
        session = nil
        if let url, error == nil, let code = pending.consume(browserCallback(url), id: id) {
            completion.resume(returning: code)
        } else {
            _ = pending.finish(id)
            completion.resume(throwing: error ?? URLError(.badURL))
        }
    }
}

#if os(iOS)
// MARK: - ASWebAuthenticationSession presentation context

private final class PresentationContextProvider: NSObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = PresentationContextProvider()

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap { $0.windows }
            .first { $0.isKeyWindow } ?? ASPresentationAnchor()
    }
}

// MARK: - Application Service

class ApplicationService {
    static let shared = ApplicationService()

    func fetchAll(archived: Bool) async throws -> [Application] {
        try await supabase
            .from("applications")
            .select()
            .eq("is_archived", value: archived)
            .order("date_applied", ascending: false)
            .execute()
            .value
    }

    func restoreArchived(id: Int) async throws {
        try await supabase.from("applications")
            .update(["archive_exempt": true])
            .eq("id", value: id)
            .eq("is_archived", value: true)
            .select("id")
            .single()
            .execute()
    }

    func insert(_ payload: ApplicationInsert) async throws -> Application {
        try await payload.submit(sessionOwner: sessionOwner, send: insertRow)
    }

    func sessionOwner() async throws -> UUID {
        try await supabase.auth.session.user.id
    }

    private func insertRow(_ payload: ApplicationInsert) async throws -> Application {
        do {
            return try await supabase
                .from("applications")
                .insert(payload)
                .select("*,is_archived")
                .single()
                .execute()
                .value
        } catch let error as PostgrestError {
            throw ApplicationSaveError(postgrestCode: error.code)
        }
    }

    func update(id: Int, from status: ApplicationStatus, _ payload: ApplicationUpdate) async throws -> Application {
        let query = try supabase.from("applications").update(payload).eq("id", value: id)
        // A concurrent web edit or a deleted row must not acknowledge an unsaved milestone.
        if status != .unknown {
            _ = query.eq("status", value: status.rawValue)
        }
        return try await query.select().single().execute().value
    }

    func changeStatus(id: Int, from old: ApplicationStatus, to new: ApplicationStatus) async throws {
        // A stale Undo must never overwrite a later edit from the web app.
        try await supabase.from("applications")
            .update(ApplicationUpdate(status: new))
            .eq("id", value: id)
            .eq("status", value: old.rawValue)
            .select("id")
            .single()
            .execute()
    }

    func delete(id: Int) async throws {
        try await supabase
            .from("applications")
            .delete()
            .eq("id", value: id)
            .execute()
    }
}
#endif
