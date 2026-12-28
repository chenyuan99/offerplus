import SwiftUI

struct AddApplicationView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ApplicationDraft()
    @StateObject private var submission = ApplicationSubmission()
    @AccessibilityFocusState private var showingGuidance: Bool

    let owner: UUID
    let onAdd: (ApplicationInsert) async throws -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section("Company") {
                    TextField("Company name", text: $draft.companyName)
                    TextField("Company URL (optional)", text: $draft.companyLink)
                        .keyboardType(.URL)
                        .autocapitalization(.none)
                }

                Section("Role") {
                    TextField("Job title", text: $draft.jobTitle)
                    TextField("Job posting URL (optional)", text: $draft.jobLink)
                        .keyboardType(.URL)
                        .autocapitalization(.none)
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
                if let error = submission.guidance {
                    Label(error, systemImage: "exclamationmark.triangle")
                        .font(.callout)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding()
                        .background(.regularMaterial)
                        .accessibilityFocused($showingGuidance)
                        .onAppear { showingGuidance = true }
                }
            }
            .disabled(submission.isSaving)
            .interactiveDismissDisabled(submission.isSaving)
            .navigationTitle("Add Application")
            .navigationBarTitleDisplayMode(.inline)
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

    private func save() async {
        if await submission.save(draft, owner: owner, using: onAdd) {
            dismiss()
        }
    }
}
