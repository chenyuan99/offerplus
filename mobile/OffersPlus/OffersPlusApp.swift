import SwiftUI
import Supabase

@main
struct OffersPlusApp: App {
    @StateObject private var authState = AuthState()

    var body: some Scene {
        WindowGroup {
            Group {
                if authState.isLoading {
                    ProgressView()
                } else if let owner = authState.owner {
                    TrackerTabs(owner: owner)
                        .id(owner)
                        .environmentObject(authState)
                } else {
                    LoginView()
                        .environmentObject(authState)
                }
            }
            .tint(Color.accentColor)
            .onOpenURL { url in Task { await authState.openEmailLink(url) } }
            .task { await authState.initialize() }
        }
    }
}
