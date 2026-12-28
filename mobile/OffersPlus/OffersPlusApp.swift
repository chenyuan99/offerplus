import AuthenticationServices
import SwiftUI
import Supabase

@main
struct OffersPlusApp: App {
    @StateObject private var authState = AuthState()

    @StateObject private var recovery = ApplicationRecovery()

    var body: some Scene {
        WindowGroup {
            Group {
                if authState.isLoading {
                    ProgressView()
                } else if let owner = authState.owner {
                    TrackerTabs(owner: owner)
                        .id(owner)
                        .environmentObject(recovery)
                        .environmentObject(authState)
                } else {
                    LoginView()
                        .environmentObject(authState)
                }
            }
            .tint(Color.accentColor)
            .alert("Account deleted", isPresented: Binding(
                get: { authState.deletionNotice != nil },
                set: { if !$0 { authState.deletionNotice = nil } }
            )) { Button("OK") { authState.deletionNotice = nil } } message: { Text(authState.deletionNotice ?? "") }
            .onReceive(NotificationCenter.default.publisher(for: ASAuthorizationAppleIDProvider.credentialRevokedNotification)) { _ in
                guard authState.providers.contains("apple") else { return }
                Task { try? await authState.signOut() }
            }
            .onOpenURL { url in Task { await authState.openEmailLink(url) } }
            .task { await authState.initialize() }
        }
    }
}
