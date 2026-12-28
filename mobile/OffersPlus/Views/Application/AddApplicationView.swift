import SwiftUI

struct ApplicationSaveFeedback: View {
    @ObservedObject var submission: ApplicationSubmission
    let reviewing: Bool
    let signIn: () -> Void
    @AccessibilityFocusState private var showingGuidance: Bool

    var body: some View {
        if submission.isSaving {
            ProgressView("Saving…").padding(8)
        } else if reviewing {
            Text("Check your list before adding again.").font(.callout).padding(8)
        } else if let error = submission.guidance {
            VStack(spacing: 4) {
                Text(error)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityFocused($showingGuidance)
                    .onAppear { showingGuidance = true }
                if submission.phase == .session {
                    Button("Sign in") { signIn() }
                }
            }
            .font(.callout)
            .frame(maxWidth: .infinity)
            .padding(8)
            .background(.regularMaterial)
        }
    }
}

struct AddApplicationView: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var authState: AuthState
    @EnvironmentObject private var recovery: ApplicationRecovery
    @State private var draft: ApplicationDraft
    @StateObject private var submission: ApplicationSubmission
    let reviewing: Bool

    let owner: UUID
    let onAdd: (ApplicationInsert) async throws -> Void

    init(owner: UUID, restoring entry: ApplicationRecovery.Entry? = nil,
         onAdd: @escaping (ApplicationInsert) async throws -> Void) {
        self.owner = owner
        self.onAdd = onAdd
        let restored = entry?.owner == owner ? entry : nil
        reviewing = restored?.uncertain == true
        _draft = State(initialValue: restored?.draft ?? ApplicationDraft())
        _submission = StateObject(wrappedValue: ApplicationSubmission(restoring: restored))
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Company") {
                    TextField("Company name", text: $draft.companyName)
                    TextField("Company URL (optional)", text: $draft.companyLink)
                        #if os(iOS)
                        .keyboardType(.URL)
                        .autocapitalization(.none)
                        #endif
                }

                Section("Role") {
                    TextField("Job title", text: $draft.jobTitle)
                    TextField("Job posting URL (optional)", text: $draft.jobLink)
                        #if os(iOS)
                        .keyboardType(.URL)
                        .autocapitalization(.none)
                        #endif
                }

                Section("Details") {
                    Picker("Status", selection: $draft.status) {
                        ForEach(ApplicationStatus.allCases.filter { $0 != .unknown }) { s in
                            Text(s.displayName).tag(s)
                        }
                    }
                    DatePicker("Applied on", selection: $draft.dateApplied, displayedComponents: .date)
                }

                Section("Notes") {
                    TextEditor(text: $draft.notes)
                        .frame(minHeight: 80)
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                ApplicationSaveFeedback(submission: submission, reviewing: reviewing) {
                    Task { await returnToLogin() }
                }
            }
            .onDisappear { submission.preserveEdits(draft, owner: owner, recovery: recovery) }
            .alert("Couldn’t open sign-in. Try again.", isPresented: $submission.signInFailed) {
                Button("OK") { submission.signInFailed = false }
            }
            .disabled(submission.isSaving)
            .interactiveDismissDisabled(submission.isSaving)
            .navigationTitle("Add Application")
            #if os(iOS)
            .navigationBarTitleDisplayMode(.inline)
            #endif
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(submission.phase == .unconfirmed ? "Close" : "Cancel") { dismiss() }.disabled(submission.isSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") { Task { await save() } }
                        .disabled(!submission.canSubmit(draft))
                }
            }
        }
    }

    private func returnToLogin() async {
        submission.preserveEdits(draft, owner: owner, recovery: recovery)
        await submission.returnToLogin(owner: owner, active: authState.owner, session: authState.sessionOwner) {
            try await authState.signOut()
        }
    }

    private func save() async {
        if await submission.save(draft, owner: owner, recovery: recovery, using: onAdd) {
            dismiss()
        }
    }
}
