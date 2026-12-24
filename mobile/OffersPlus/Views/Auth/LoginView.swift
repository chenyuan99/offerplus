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

#if os(iOS)
import AuthenticationServices
import SwiftUI

//= openspec/changes/improve-ios-tracker/specs/improve-ios-tracker/spec.md#requirement-account-access
//# The iOS login screen SHALL support passwordless email and GitHub alongside password and Google.
struct LoginView: View {
    @EnvironmentObject var authState: AuthState
    @State private var email = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?
    @State private var message: String?

    private var address: String { email.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var signingIn: Bool { busy || authState.openingLink }

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-welcome-and-first-application
                //# The iOS app SHALL greet users at sign-in and show the calm mascot only on a successfully loaded empty tracker.
                OwlfferLoadingPose(isLoading: signingIn, idleMood: .hello, size: 92)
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
                action(.google)
                action(.github)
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
