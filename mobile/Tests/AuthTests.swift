import AuthenticationServices
import CryptoKit
import Foundation
import Supabase

// Standalone macOS dependencies. Exercise the pinned SDK without Keychain or network access.
enum Config {
    static let supabaseURL = URL(string: "https://auth.invalid")!
    static let supabaseAnonKey = "fixture"
}

enum CooldownStore {
    static func removeReminders() async {}
}

private final class MemoryStorage: AuthLocalStorage, @unchecked Sendable {
    private let lock = NSLock()
    private var records: [String: Data] = [:]

    func store(key: String, value: Data) throws { lock.withLock { records[key] = value } }
    func retrieve(key: String) throws -> Data? {
        guard let data = lock.withLock({ records[key] }) else { throw URLError(.resourceUnavailable) }
        return data
    }
    func remove(key: String) throws { lock.withLock { records[key] = nil } }
}

let accountStorage = AccountStorage(keychain: MemoryStorage())

struct FixtureClient {
    let auth = AuthClient(
        url: Config.supabaseURL, flowType: .pkce, localStorage: accountStorage,
        fetch: { try await AuthTests.respond(to: $0) },
        autoRefreshToken: false, emitLocalSessionAsInitialSession: true
    )
}

let supabase = FixtureClient()

@MainActor
private final class TestSession: LoginSession {
    let complete: ASWebAuthenticationSession.CompletionHandler
    var starts = true
    var cancelled = false

    init(complete: @escaping ASWebAuthenticationSession.CompletionHandler) {
        self.complete = complete
    }

    func start() -> Bool { starts }
    func cancel() { cancelled = true }
}

@MainActor
enum AuthTests {
    private static let returning = UUID()
    private static let fresh = UUID()
    private static var provider = "email"
    private static var wrongOwner = false
    private static var exchanges = 0
    private static var challenge: String?
    private static let callback = URL(string: "io.offerplus://login-callback?code=sample")!
    private static let email = URL(string: "io.offerplus://email-callback?code=sample")!

    private static func query(_ url: URL, _ name: String) -> String? {
        URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == name }?.value
    }

    static func respond(to request: URLRequest) throws -> (Data, URLResponse) {
        let url = request.url!
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
        let empty = (Data("{}".utf8), response)
        if url.path == "/logout" { return empty }
        guard let payload = request.httpBody,
              let body = try JSONSerialization.jsonObject(with: payload) as? [String: Any] else {
            preconditionFailure("Missing request body")
        }
        if url.path == "/otp" {
            precondition(query(url, "redirect_to") == "io.offerplus://email-callback")
            precondition(body["create_user"] as? Bool == false)
            challenge = body["code_challenge"] as? String
            provider = "email"
            return empty
        }
        precondition(url.path == "/token")
        switch query(url, "grant_type") {
        case "pkce":
            exchanges += 1
            guard let verifier = body["code_verifier"] as? String else { preconditionFailure("Missing verifier") }
            let digest = Data(SHA256.hash(data: Data(verifier.utf8))).base64EncodedString()
                .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "")
            precondition(challenge == digest && body["auth_code"] as? String == "sample")
            challenge = nil
        case "password": provider = "email"
        case "refresh_token": break
        default: preconditionFailure("Unexpected grant")
        }
        let owner = provider == "linkedin_oidc" ? returning : fresh
        let timestamp = "2026-01-01T00:00:00Z"
        let user: [String: Any] = [
            "id": owner.uuidString, "aud": "authenticated", "created_at": timestamp, "updated_at": timestamp,
            "identities": [["id": "sample", "user_id": (wrongOwner ? fresh : owner).uuidString, "provider": provider]]
        ]
        let data = try JSONSerialization.data(withJSONObject: [
            "user": user, "access_token": UUID().uuidString, "refresh_token": UUID().uuidString,
            "expires_in": 3600, "expires_at": Date().timeIntervalSince1970 + 3600, "token_type": "bearer"
        ])
        return (data, response)
    }

    private static func wait(until condition: () -> Bool) async throws {
        let deadline = ContinuousClock.now + .seconds(5)
        while !condition() {
            guard ContinuousClock.now < deadline else { throw URLError(.timedOut) }
            try await Task.sleep(for: .milliseconds(5))
        }
    }

    private static func reject(_ action: () async throws -> Void) async {
        do {
            try await action()
            preconditionFailure("Unexpected success")
        } catch {}
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-pending-callback
    //# The app SHALL consume only one exact OAuth code callback for the current system session using explicit provider mapping and PKCE.
    private static func browserFailures() async throws {
        let url = Config.supabaseURL
        var sessions = [TestSession]()
        let browser = LoginBrowser { _, complete in
            let session = TestSession(complete: complete)
            sessions.append(session)
            return session
        }
        let first = Task { try await browser.run(url) }
        try await wait { sessions.count == 1 }
        await reject { _ = try await browser.run(url) }
        first.cancel()
        await reject { _ = try await first.value }
        precondition(sessions[0].cancelled)
        let second = Task { try await browser.run(url) }
        try await wait { sessions.count == 2 }
        sessions[0].complete(callback, nil)
        sessions[1].complete(URL(string: "io.offerplus://login-callback?error=access_denied"), nil)
        await reject { _ = try await second.value }
        // A redirect may inherit an empty fragment from the preceding browser navigation.
        let inherited = URL(string: callback.absoluteString + "#")!
        let bound = Task { try await browser.run(url) }
        try await wait { sessions.count == 3 }
        sessions[1].complete(URL(string: "io.offerplus://login-callback?code=stale#"), nil)
        sessions[2].complete(inherited, nil)
        sessions[2].complete(inherited, nil)
        let code = try await bound.value
        precondition(code == "sample")
        let invalidReturns = ["#sb=", "#error=denied", "##", "&state=extra#", "&code=other#", "%23#",
                              "&error=denied#"].map { URL(string: callback.absoluteString + $0)! }
        for invalid in invalidReturns + [URL(string: email.absoluteString + "#")!,
                                         URL(string: "io.offerplus://login-callback/?code=sample#")!] {
            let rejected = LoginBrowser { _, complete in
                complete(invalid, nil)
                return TestSession(complete: complete)
            }
            await reject { _ = try await rejected.run(url) }
        }
        precondition(LoginMethod.code(in: inherited, redirect: LoginMethod.callback!) == nil)
        precondition(LoginMethod.emailCode(in: URL(string: email.absoluteString + "#")!) == nil)
        let timeout = LoginBrowser(duration: .milliseconds(5)) { TestSession(complete: $1) }
        do {
            _ = try await timeout.run(url)
            preconditionFailure("Expected a timeout")
        } catch URLError.timedOut {}
        let failed = LoginBrowser { _, complete in
            let session = TestSession(complete: complete)
            session.starts = false
            return session
        }
        await reject { _ = try await failed.run(url) }
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-session-isolation
    //# The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.
    private static func providers(_ state: AuthState) async throws {
        let storage = AccountStorage(keychain: MemoryStorage())
        var previous: Data?
        await reject { try await state.signIn(.apple, email: "", password: "") }
        for (method, name) in [(LoginMethod.linkedin, "linkedin_oidc"), (.google, "google"), (.github, "github")] {
            provider = name
            let before = exchanges
            try await state.signIn(method, email: "", password: "")
            try await wait { state.owner != nil }
            precondition(state.providers == [name] && exchanges == before + 1)
            precondition(state.owner == (method == .linkedin ? returning : fresh))
            await reject { try await state.signIn(.linkedin, email: "", password: "") }
            let prior = try await supabase.auth.session
            let refreshed = try await supabase.auth.refreshSession()
            precondition(refreshed.user.id == prior.user.id && prior.accessToken != refreshed.accessToken)
            try await state.signOut()
            try await wait { state.owner == nil }
            let stale = try JSONEncoder().encode(refreshed)
            await reject { try storage.store(key: "session", value: stale) }
            await reject {
                try await storage.authorizing(method) {
                    storage.invalidate()
                    try storage.store(key: "session", value: stale)
                }
            }
            try await storage.authorizing(method) { try storage.store(key: "session", value: stale) }
            if let previous {
                await reject { try storage.store(key: "session", value: previous) }
                let stored = try storage.retrieve(key: "session")
                precondition(stored == stale)
            }
            try storage.remove(key: "session")
            if method == .linkedin { previous = stale }
        }
        provider = "linkedin_oidc"
        wrongOwner = true
        await reject { try await state.signIn(.linkedin, email: "", password: "") }
        wrongOwner = false
        precondition(state.sessionOwner == nil)
        try await state.signIn(.password, email: "sample@example.invalid", password: UUID().uuidString)
        try await wait { state.owner == fresh }
        try await state.signOut()
        try await wait { state.owner == nil }
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-email-link-upgrades
    //# The app SHALL redeem a pending legacy or current email link once on its original redirect independently of LinkedIn availability.
    private static func links(_ state: AuthState, defaults: UserDefaults) async throws {
        for legacy in [true, false] {
            try await state.signIn(.email, email: "sample@example.invalid", password: "")
            if legacy {
                defaults.removeObject(forKey: "emailSignInDeadline")
                defaults.set(true, forKey: "awaitingEmailSignIn")
            }
            let before = exchanges
            await state.openEmailLink(legacy ? email : callback)
            precondition(exchanges == before && state.sessionOwner == nil)
            await state.openEmailLink(legacy ? callback : email)
            try await wait { state.owner == fresh }
            precondition(exchanges == before + 1 && !state.openingLink && state.linkError == nil)
            try await state.signOut()
            try await wait { state.owner == nil }
            await state.openEmailLink(legacy ? callback : email)
            precondition(exchanges == before + 1 && state.sessionOwner == nil)
        }
        PendingEmailLink(defaults: defaults).sent(now: .distantPast)
        await state.openEmailLink(email)
        precondition(state.linkError != nil && state.sessionOwner == nil)
    }

    static func run() async throws {
        try await browserFailures()
        let suite = UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let browser = LoginBrowser { url, complete in
            precondition(query(url, "provider") == provider && query(url, "scopes") == nil)
            precondition(query(url, "redirect_to") == "io.offerplus://login-callback")
            precondition(query(url, "code_challenge_method") == "s256")
            challenge = query(url, "code_challenge")
            let result = provider == "google" ? URL(string: callback.absoluteString + "#")! : callback
            complete(result, nil)
            complete(result, nil)
            return TestSession(complete: complete)
        }
        for enabled in [false, true] {
            let state = AuthState(defaults: defaults, linkedInEnabled: enabled, browser: browser)
            let listener = Task { await state.initialize() }
            defer { listener.cancel() }
            try await wait { !state.isLoading }
            if enabled {
                try await providers(state)
            } else {
                await reject { try await state.signIn(.linkedin, email: "", password: "") }
            }
            try await links(state, defaults: defaults)
        }
    }
}
