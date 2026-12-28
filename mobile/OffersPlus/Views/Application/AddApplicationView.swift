import SwiftUI

struct AddApplicationView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ApplicationDraft()
    @State private var isSaving = false
    @State private var error: String?
    @State private var unconfirmed = false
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
                if let error {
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
            .disabled(isSaving)
            .interactiveDismissDisabled(isSaving)
            .navigationTitle("Add Application")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(unconfirmed ? "Close" : "Cancel") { dismiss() }.disabled(isSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") { Task { await save() } }
                        .disabled(isSaving || unconfirmed || !draft.canSubmit)
                }
            }
        }
    }

    private func save() async {
        guard !isSaving, !unconfirmed, draft.canSubmit else { return }
        isSaving = true
        error = nil
        let payload = ApplicationInsert(owner: owner, draft: draft)
        do {
            try await onAdd(payload)
            dismiss()
        } catch ApplicationSaveError.unconfirmed {
            unconfirmed = true
            error = "Couldn’t confirm the save. Close to refresh your applications before trying again."
        } catch {
            self.error = "Couldn’t save this application. Check your sign-in and try again."
        }
        isSaving = false
    }
}
