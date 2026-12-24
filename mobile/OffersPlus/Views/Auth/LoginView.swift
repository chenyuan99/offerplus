import CryptoKit
import Foundation

enum LoginMethod: String, CaseIterable {
    case password = "Sign in"
    case email = "Send magic link"
    case google = "Continue with Google"
    case github = "Continue with GitHub"

    static let scheme = "io.offerplus"
    static let callback = URL(string: scheme + "://login-callback")

    func available(email: String, password: String) -> Bool {
        switch self {
        case .password: return !email.isEmpty && !password.isEmpty
        case .email: return !email.isEmpty
        case .google, .github: return true
        }
    }

    static func emailCode(in url: URL) -> String? {
        guard url.scheme == scheme, url.host == callback?.host, url.path.isEmpty,
              url.port == nil, url.user == nil, url.password == nil, url.fragment == nil,
              let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              items.count == 1, items.first?.name == "code",
              let code = items.first?.value, !code.isEmpty else { return nil }
        return code
    }
}

struct LoginProviders: Decodable {
    let external: [String: Bool]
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
struct LoginView: View {
    @EnvironmentObject var authState: AuthState
    @Environment(\.colorScheme) private var colorScheme
    @State private var providers: LoginProviders?
    @State private var providerLookupFailed = false
    @State private var challenge: AppleChallenge?
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @State private var message: String?

    private var address: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var signingIn: Bool { busy || authState.openingLink }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-welcome-and-first-application
                //# The iOS app SHALL greet users at sign-in and show the calm mascot only on a successfully loaded empty tracker.
                OwlfferLoadingPose(isLoading: signingIn, idleMood: .hello, size: 76)
                    .padding(14).background(Color("OwlMint"), in: RoundedRectangle(cornerRadius: 30))
                Text("OfferPlus").font(.largeTitle.bold()).foregroundStyle(Color.accentColor)
                Text("Sign in to your application tracker")
                    .foregroundStyle(.secondary).padding(.bottom)
                TextField("Email", text: $email)
                    .textContentType(.emailAddress)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                SecureField("Password", text: $password)
                    .textContentType(.password)
                if signingIn { Text("Signing in…").foregroundStyle(.secondary) }
                if let reason = authState.linkError ?? error {
                    Text(reason).foregroundStyle(.red)
                } else if let message {
                    Text(message).foregroundStyle(.secondary)
                }
                action(.password).buttonStyle(.borderedProminent)
                action(.email)
                Divider()
                if let providers {
                    if providers.apple { appleButton }
                    if providers.google { action(.google) }
                    if providers.github { action(.github) }
                } else if providerLookupFailed {
                    Button("Retry loading sign-in options") { Task { await loadProviders() } }
                } else {
                    ProgressView("Checking sign-in options…")
                }
                HStack(spacing: 22) {
                    Link("Privacy", destination: OfferPlusLinks.privacy)
                    Link("Terms", destination: OfferPlusLinks.terms)
                    Link("Support", destination: OfferPlusLinks.support)
                }.font(.subheadline).padding(.vertical, 8)
            }
            .disabled(signingIn)
            .textFieldStyle(.roundedBorder)
            .buttonStyle(.bordered)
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
            self.challenge = nil
            busy = true
            Task {
                defer { busy = false }
                do { try await authState.signInWithApple(result, nonce: challenge.nonce) }
                catch {
                    if (error as? ASAuthorizationError)?.code != .canceled {
                        self.error = "Apple sign-in failed. Try again or use another method."
                    }
                }
            }
        }
        .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
        .frame(height: 50)
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func action(_ method: LoginMethod) -> some View {
        Button {
            Task { await signIn(method) }
        } label: {
            Text(method.rawValue).frame(maxWidth: .infinity)
        }
        .disabled(!method.available(email: address, password: password))
    }

    private func signIn(_ method: LoginMethod) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        error = nil
        authState.linkError = nil
        message = nil
        do {
            try await authState.signIn(method, email: address, password: password)
            if method == .email {
                message = "Check your email and open the sign-in link on this device."
            }
        } catch {
            if (error as? ASWebAuthenticationSessionError)?.code != .canceledLogin {
                self.error = error.localizedDescription
            }
        }
    }
}
#endif
