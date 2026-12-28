import Foundation
import AuthenticationServices
import Supabase
import WidgetKit

let supabase = SupabaseClient(
    supabaseURL: Config.supabaseURL,
    supabaseKey: Config.supabaseAnonKey,
    options: SupabaseClientOptions(
        auth: .init(emitLocalSessionAsInitialSession: true)
    )
)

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
    private let pendingLinkKey = "awaitingEmailSignIn"

    func initialize() async {
        for await state in supabase.auth.authStateChanges {
            providers = state.session?.user.identities?.map { $0.provider }.sorted() ?? []
            owner = state.session?.user.id
            if isAuthenticated { UserDefaults.standard.removeObject(forKey: pendingLinkKey) }
            isLoading = false
            syncExtensionSession(session: state.session)
            if state.session == nil { await CooldownStore.removeReminders() }
        }
    }

    private func syncExtensionSession(session: Session?) {
        SharedSession.replace(with: session.map {
            SharedSession(owner: $0.user.id, accessToken: $0.accessToken)
        })
        WidgetCenter.shared.reloadAllTimelines()
    }

    func signInWithApple(_ result: Result<ASAuthorization, Error>, nonce: String) async throws {
        guard let credential = try result.get().credential as? ASAuthorizationAppleIDCredential,
              let identity = credential.identityToken,
              let token = String(data: identity, encoding: .utf8) else {
            throw URLError(.userAuthenticationRequired)
        }
        try await supabase.auth.signInWithIdToken(
            credentials: .init(provider: .apple, idToken: token, nonce: nonce)
        )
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
        switch method {
        case .password:
            try await supabase.auth.signIn(email: email, password: password)
        case .email:
            try await supabase.auth.signInWithOTP(
                email: email, redirectTo: LoginMethod.callback, shouldCreateUser: false
            )
            UserDefaults.standard.set(true, forKey: pendingLinkKey)
        case .google, .github:
            UserDefaults.standard.removeObject(forKey: pendingLinkKey)
            try await signInWithProvider(method)
        }
    }

    func openEmailLink(_ url: URL) async {
        guard !isAuthenticated, !openingLink, UserDefaults.standard.bool(forKey: pendingLinkKey),
              url.scheme == LoginMethod.scheme, url.host == LoginMethod.callback?.host else { return }
        openingLink = true
        defer { openingLink = false }
        do {
            guard let code = LoginMethod.emailCode(in: url) else { throw URLError(.badURL) }
            _ = try await supabase.auth.exchangeCodeForSession(authCode: code)
            UserDefaults.standard.removeObject(forKey: pendingLinkKey)
            linkError = nil
        } catch {
            linkError = "This sign-in link is invalid or expired. Request a new link."
        }
    }

    private func signInWithProvider(_ method: LoginMethod) async throws {
        try await supabase.auth.signInWithOAuth(
            provider: method == .google ? .google : .github,
            redirectTo: LoginMethod.callback,
            queryParams: method == .google ? [("prompt", "select_account")] : []
        ) { url in
            try await withCheckedThrowingContinuation { continuation in
                let session = ASWebAuthenticationSession(
                    url: url,
                    callbackURLScheme: LoginMethod.scheme
                ) { callbackURL, error in
                    if let error = error {
                        continuation.resume(throwing: error)
                    } else if let callbackURL = callbackURL {
                        continuation.resume(returning: callbackURL)
                    } else {
                        continuation.resume(throwing: URLError(.badServerResponse))
                    }
                }
                session.prefersEphemeralWebBrowserSession = false
                session.presentationContextProvider = PresentationContextProvider.shared
                if !session.start() {
                    continuation.resume(throwing: URLError(.cannotLoadFromNetwork))
                }
            }
        }
    }

    func signOut() async throws {
        try await supabase.auth.signOut(scope: .local)
    }
}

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
