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
    private let pendingLinkKey = "awaitingEmailSignIn"

    func initialize() async {
        for await state in supabase.auth.authStateChanges {
            owner = state.session?.user.id
            if isAuthenticated { UserDefaults.standard.removeObject(forKey: pendingLinkKey) }
            isLoading = false
            syncCredentialsToWidget(session: state.session)
            if state.session == nil { await CooldownStore.removeReminders() }
        }
    }

    private func syncCredentialsToWidget(session: Session?) {
        let defaults = UserDefaults(suiteName: "group.io.offerplus")
        if let session {
            defaults?.set(session.user.id.uuidString, forKey: "sessionOwner")
            defaults?.set(Config.supabaseURL.absoluteString, forKey: "supabaseURL")
            defaults?.set(Config.supabaseAnonKey,             forKey: "anonKey")
            defaults?.set(session.accessToken,                forKey: "accessToken")
            defaults?.set(true,                               forKey: "isSignedIn")
        } else {
            defaults?.removeObject(forKey: "sessionOwner")
            defaults?.removeObject(forKey: "activeApplications")
            defaults?.removeObject(forKey: "accessToken")
            defaults?.set(false, forKey: "isSignedIn")
        }
        WidgetCenter.shared.reloadAllTimelines()
    }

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
        try await supabase.auth.signOut()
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

    func fetchAll() async throws -> [Application] {
        try await supabase
            .from("applications")
            .select()
            .order("date_applied", ascending: false)
            .execute()
            .value
    }

    func insert(_ payload: ApplicationInsert) async throws -> Application {
        try await supabase
            .from("applications")
            .insert(payload)
            .select()
            .single()
            .execute()
            .value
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
