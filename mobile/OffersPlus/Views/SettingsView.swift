import SwiftUI

struct SettingsView: View {
    @EnvironmentObject private var auth: AuthState
    @Environment(\.dismiss) private var dismiss
    @AppStorage("showEmployerLogos") private var showLogos = true
    @State private var confirmSignOut = false
    @State private var signOutFailed = false

    private var version: String {
        let info = Bundle.main.infoDictionary
        let version = info?["CFBundleShortVersionString"] as? String ?? ""
        let build = info?["CFBundleVersion"] as? String ?? ""
        return "OfferPlus \(version) (\(build))"
    }

    private var providers: String {
        let names = auth.providers.map { $0 == "github" ? "GitHub" : $0.capitalized }
        return names.isEmpty ? "Signed in" : names.joined(separator: " · ")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    NavigationLink {
                        Form {
                            Section("Signed in as") {
                                Text(auth.email ?? "Email unavailable").textSelection(.enabled)
                                LabeledContent("Sign-in methods", value: providers)
                            }
                            Section("Extensions") {
                                Label(SharedSession.current?.owner == auth.owner ? "Widget and sharing connected" : "Open the app again to reconnect",
                                      systemImage: "lock.shield")
                            }
                        }.navigationTitle("Profile")
                    } label: {
                        HStack(spacing: 16) {
                            OwlfferView(mood: .hello, size: 60)
                                .padding(6).background(Color("OwlMint"), in: RoundedRectangle(cornerRadius: 20))
                            VStack(alignment: .leading, spacing: 4) {
                                Text("Your profile").font(.headline)
                                Text(providers).foregroundStyle(.secondary).font(.subheadline)
                            }
                        }.padding(.vertical, 6)
                    }
                }
                Section {
                    Toggle(isOn: $showLogos) {
                        Label("Employer logos", systemImage: "building.2")
                    }.tint(Color.accentColor)
                } footer: {
                    Text("Logos provided by [Logo.dev](https://www.logo.dev). Turn this off to show initials and stop sharing employer names or domains.")
                }
                Section("Help & privacy") {
                    resource("Help & support", icon: "questionmark.circle", url: OfferPlusLinks.support)
                    resource("Privacy policy", icon: "hand.raised", url: OfferPlusLinks.privacy)
                    resource("Terms of service", icon: "doc.text", url: OfferPlusLinks.terms)
                }
                Section {
                    Button { confirmSignOut = true } label: {
                        Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                    }
                    if let owner = auth.owner {
                        NavigationLink {
                            DeleteAccountView(owner: owner)
                        } label: {
                            Label("Delete account", systemImage: "trash").foregroundStyle(.red)
                        }
                    }
                } footer: {
                    Text(version).frame(maxWidth: .infinity).padding(.top, 10)
                }
            }
            .navigationTitle("Settings")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } }
            }
            .confirmationDialog("Sign out on this device?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sign out", role: .destructive) {
                    Task {
                        do { try await auth.signOut() }
                        catch { signOutFailed = true }
                    }
                }
            }
            .alert("Couldn’t sign out. Try again.", isPresented: $signOutFailed) { Button("OK") { signOutFailed = false } }
        }
    }

    private func resource(_ title: String, icon: String, url: URL) -> some View {
        Link(destination: url) {
            HStack {
                Label(title, systemImage: icon)
                Spacer()
                Image(systemName: "arrow.up.right").font(.footnote.bold()).foregroundStyle(.secondary)
            }
        }
    }
}

private struct DeleteAccountView: View {
    let owner: UUID
    @EnvironmentObject private var auth: AuthState
    @State private var text = ""
    @State private var confirming = false
    @State private var deleting = false
    @State private var failure: String?

    private var request: DeletionRequest? { DeletionRequest(owner: owner, confirmation: text) }

    var body: some View {
        Form {
            Section {
                Label("This cannot be undone", systemImage: "exclamationmark.triangle").font(.headline)
                Text("Deleting your OfferPlus account removes your applications, notes, saved jobs, cooldowns, résumés and uploaded files across all devices and the web.")
                Text("Save anything you need first. For your security, sign in again if it’s been more than 15 minutes.")
                if auth.providers.contains("apple") {
                    Text("After deletion, remove OfferPlus in Settings → Apple Account → Sign in with Apple.")
                }
            }
            Section("Type DELETE to confirm") {
                TextField("DELETE", text: $text)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                Button(role: .destructive) { confirming = true } label: {
                    if deleting { ProgressView() } else { Text("Delete my account") }
                }.disabled(request == nil)
                if let failure { Text(failure).foregroundStyle(.red) }
            }
        }
        .disabled(deleting)
        .navigationBarBackButtonHidden(deleting)
        .interactiveDismissDisabled(deleting)
        .navigationTitle("Delete account")
        .alert("Permanently delete your account?", isPresented: $confirming) {
            Button("Cancel", role: .cancel) { text = "" }
            Button("Delete permanently", role: .destructive) {
                guard let request, !deleting else { return }
                deleting = true
                failure = nil
                Task {
                    defer { deleting = false }
                    do { try await auth.deleteAccount(request) }
                    catch RemovalError.reauthenticate {
                        failure = "Sign out, sign back in and try again within 15 minutes."
                    } catch {
                        failure = "We couldn’t confirm deletion. Some files may have been removed. Try again or contact support@offerplus.io."
                    }
                }
            }
        } message: {
            Text("This removes the OfferPlus account for \(auth.email ?? "this user") on all devices.")
        }
    }
}
