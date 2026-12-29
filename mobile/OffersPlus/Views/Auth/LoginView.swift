import CryptoKit
import Foundation

enum LoginMethod: String, CaseIterable {
    case apple = "Continue with Apple"
    case password = "Sign in"
    case email = "Send magic link"
    case google = "Continue with Google"
    case linkedin = "Continue with LinkedIn"
    case github = "Continue with GitHub"

    static let scheme = "io.offerplus"
    static let callback = URL(string: scheme + "://login-callback")

    static let emailCallback = URL(string: scheme + "://email-callback")!

    func available(email: String, password: String) -> Bool {
        switch self {
        case .password: return !email.isEmpty && !password.isEmpty
        case .email: return !email.isEmpty
        case .apple, .google, .linkedin, .github: return true
        }
    }

    static func emailCode(in url: URL) -> String? {
        code(in: url, redirect: emailCallback)
    }

    static func code(in url: URL, redirect: URL) -> String? {
        let prefix = redirect.absoluteString + "?code="
        guard url.baseURL == nil, url.absoluteString.hasPrefix(prefix) else { return nil }
        let value = url.absoluteString.dropFirst(prefix.count)
        guard !value.isEmpty, value.utf8.count <= 1024,
              value.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "-._~".contains($0)) })
        else { return nil }
        return String(value)
    }
}

//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-email-link-upgrades
//# The app SHALL redeem a pending legacy or current email link once on its original redirect independently of LinkedIn availability.
struct PendingEmailLink {
    let defaults: UserDefaults
    private let legacyKey = "awaitingEmailSignIn"
    private let deadlineKey = "emailSignInDeadline"

    func clear() {
        defaults.removeObject(forKey: legacyKey)
        defaults.removeObject(forKey: deadlineKey)
    }

    func sent(now: Date = Date()) {
        clear()
        defaults.set(now.addingTimeInterval(3600), forKey: deadlineKey)
    }

    // Only a pre-upgrade email request may use the old shared host. The old
    // marker stores no timestamp. Supabase enforces expiry and verifies PKCE.
    func consume(_ url: URL, now: Date = Date()) throws -> String? {
        if let deadline = defaults.object(forKey: deadlineKey) as? Date {
            guard let code = LoginMethod.emailCode(in: url) else { return nil }
            clear()
            guard now < deadline else { throw URLError(.timedOut) }
            return code
        }
        guard defaults.bool(forKey: legacyKey), let redirect = LoginMethod.callback,
              let code = LoginMethod.code(in: url, redirect: redirect) else { return nil }
        clear()
        return code
    }
}

//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-pending-callback
//# The app SHALL consume only one exact OAuth code callback for the current system session using explicit provider mapping and PKCE.
struct PendingLogin {
    private var request: (id: UUID, deadline: ContinuousClock.Instant)?

    mutating func start(now: ContinuousClock.Instant = .now) -> UUID? {
        guard request == nil else { return nil }
        let id = UUID()
        request = (id, now + .seconds(180))
        return id
    }

    mutating func finish(_ id: UUID) -> Bool {
        guard request?.id == id else { return false }
        request = nil
        return true
    }

    mutating func consume(_ url: URL, id: UUID, now: ContinuousClock.Instant = .now) -> String? {
        guard let request, finish(id), now < request.deadline, let redirect = LoginMethod.callback else { return nil }
        return LoginMethod.code(in: url, redirect: redirect)
    }
}

//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-provider-availability
//# The app SHALL offer LinkedIn only with both iOS rollout and LinkedIn OIDC enabled and start one sign-in at a time.
struct LoginProviders: Decodable {
    let external: [String: Bool]
    static var rollout: Bool {
        Bundle.main.object(forInfoDictionaryKey: "OfferPlusLinkedInEnabled") as? String == "YES"
    }

    func buttons(rollout: Bool) -> [LoginMethod] {
        var buttons = [LoginMethod]()
        if google { buttons.append(.google) }
        if rollout && external["linkedin_oidc"] == true { buttons.append(.linkedin) }
        if github { buttons.append(.github) }
        return buttons
    }

    static func displayName(_ name: String) -> String {
        switch name {
        case "linkedin_oidc", "linkedin": return "LinkedIn"
        case "github": return "GitHub"
        default: return name.capitalized
        }
    }

    var apple: Bool { external["apple"] == true }
    var github: Bool { external["github"] == true }
    var google: Bool { external["google"] == true }
}

enum OfferPlusLinks {
    private static let website: URL = {
        var parts = URLComponents()
        parts.scheme = "https"
        parts.host = Bundle.main.object(forInfoDictionaryKey: "OfferPlusWebsiteHost") as? String ?? "www.offerplus.io"
        return parts.url!
    }()

    static let privacy = website.appendingPathComponent("privacy")
    static let support = website.appendingPathComponent("support")
    static let terms = website.appendingPathComponent("terms")
}

struct AppleChallenge {
    let nonce = UUID().uuidString
    var hash: String {
        SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}

//= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-access
//# The iOS app SHALL offer native Apple sign-in and require explicit confirmation in account settings before requesting deletion.
struct DeletionRequest: Encodable {
    let owner: UUID
    let confirmation: String

    init?(owner: UUID?, confirmation: String) {
        guard let owner, confirmation == "DELETE" else { return nil }
        self.owner = owner
        self.confirmation = confirmation
    }
}

enum RemovalError: Error { case reauthenticate, incomplete }

#if os(iOS)
import AuthenticationServices
import SwiftUI

//= openspec/changes/improve-ios-tracker/specs/improve-ios-tracker/spec.md#requirement-account-access
//# The iOS login screen SHALL support passwordless email and GitHub alongside password and Google.
//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-sign-in-recovery
//# The app SHALL restore accessible choices after cancellation and announce a retry after failure or timeout.
struct LoginView: View {
    @EnvironmentObject var authState: AuthState
    @Environment(\.colorScheme) private var colorScheme
    @State private var providers: LoginProviders?
    @State private var providerLookupFailed = false
    @State private var challenge: AppleChallenge?
    @State private var email = ""
    @State private var password = ""
    @State private var active: LoginMethod?
    @AccessibilityFocusState private var focus: LoginMethod?
    @AccessibilityFocusState private var appleFocused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var error: String?
    @State private var message: String?

    private var address: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var signingIn: Bool { active != nil || challenge != nil || authState.openingLink }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-welcome-and-first-application
                //# The iOS app SHALL greet users at sign-in and show the calm mascot only on a successfully loaded empty tracker.
                OwlfferLoadingPose(isLoading: false, idleMood: .hello, size: 76)
                    .padding(14).background(Color("OwlMint"), in: RoundedRectangle(cornerRadius: 30))
                Text("OfferPlus").font(.largeTitle.bold()).foregroundStyle(Color.accentColor)
                Text("Sign in to your application tracker")
                    .foregroundStyle(.primary).padding(.bottom)
                if let reason = authState.linkError ?? error {
                    Text(reason).foregroundStyle(.primary)
                        .onAppear { UIAccessibility.post(notification: .announcement, argument: reason) }
                } else if let message {
                    Text(message).foregroundStyle(.secondary)
                }
                if let providers {
                    if providers.apple { appleButton }
                    ForEach(providers.buttons(rollout: LoginProviders.rollout), id: \.self) { method in
                        action(method)
                    }
                } else if providerLookupFailed {
                    Button("Retry loading sign-in options") { Task { await loadProviders() } }
                } else {
                    ProgressView("Checking sign-in options…")
                }
                Divider()
                TextField("Email", text: $email)
                    .frame(minHeight: 44)
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Password", text: $password)
                    .frame(minHeight: 44)
                    .textContentType(.password)
                action(.password).buttonStyle(.borderedProminent)
                action(.email)
                let layout = typeSize.isAccessibilitySize ? AnyLayout(VStackLayout()) : AnyLayout(HStackLayout(spacing: 22))
                layout {
                    Link("Privacy", destination: OfferPlusLinks.privacy).frame(minHeight: 44)
                    Link("Terms", destination: OfferPlusLinks.terms).frame(minHeight: 44)
                    Link("Support", destination: OfferPlusLinks.support).frame(minHeight: 44)
                }.font(.subheadline)
            }
            .disabled(signingIn)
            .textFieldStyle(.roundedBorder)
            .buttonStyle(.bordered)
            .buttonBorderShape(.roundedRectangle(radius: 12))
            .controlSize(.large)
            .frame(maxWidth: 440)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .scrollDismissesKeyboard(.interactively)
        .task { await loadProviders() }
    }

    private func loadProviders() async {
        providerLookupFailed = false
        var request = URLRequest(url: Config.supabaseURL.appendingPathComponent("auth/v1/settings"))
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.timeoutInterval = 8
        do {
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            providers = try JSONDecoder().decode(LoginProviders.self, from: data)
        } catch {
            providerLookupFailed = true
        }
    }

    private var appleButton: some View {
        SignInWithAppleButton(.continue) { request in
            let challenge = AppleChallenge()
            self.challenge = challenge
            request.requestedScopes = [.email]
            request.nonce = challenge.hash
            error = nil
            message = nil
            authState.linkError = nil
        } onCompletion: { result in
            guard let challenge else { return }
            Task {
                defer { self.challenge = nil }
                do { try await authState.signInWithApple(result, nonce: challenge.nonce) }
                catch {
                    if (error as? ASAuthorizationError)?.code == .canceled {
                        self.challenge = nil
                        await Task.yield()
                        appleFocused = true
                    } else {
                        self.error = "Apple sign-in failed. Try again or use another method."
                    }
                }
            }
        }
        .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
        .frame(height: 50)
        .accessibilityLabel(LoginMethod.apple.rawValue)
        .accessibilityFocused($appleFocused)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func action(_ method: LoginMethod) -> some View {
        Button {
            guard !signingIn else { return }
            active = method
            focus = nil
            Task { await signIn(method) }
        } label: {
            HStack(spacing: 10) {
                if active == method || (method == .email && authState.openingLink) {
                    ProgressView().accessibilityHidden(true)
                } else if method == .linkedin {
                    Image("LinkedIn").resizable().frame(width: 24, height: 24)
                        .accessibilityHidden(true)
                }
                Text(method.rawValue).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, minHeight: 30)
        }
        .frame(minHeight: 44)
        .accessibilityLabel(method.rawValue)
        .accessibilityValue(active == method ? "Signing in" : "")
        .accessibilityFocused($focus, equals: method)
        .disabled(!method.available(email: address, password: password))
    }

    private func signIn(_ method: LoginMethod) async {
        defer { active = nil }
        error = nil
        authState.linkError = nil
        message = nil
        do {
            try await authState.signIn(method, email: address, password: password)
            if method == .email {
                message = "Check your email and open the sign-in link on this device."
            }
        } catch {
            if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin || error is CancellationError {
                active = nil
                await Task.yield()
                focus = method
            } else {
                self.error = "Sign-in didn’t finish. Try again or choose another method."
            }
        }
    }
}
#endif
