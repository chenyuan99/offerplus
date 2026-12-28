import SwiftUI

struct AddApplicationView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var draft = ApplicationDraft()
    @State private var isSaving = false
    @State private var error: String?

    let owner: UUID
    let onAdd: (Application) -> Void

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

                if let error {
                    Section {
                        Text(error).foregroundStyle(.red).font(.caption)
                    }
                }
            }
            .disabled(isSaving)
            .interactiveDismissDisabled(isSaving)
            .navigationTitle("Add Application")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(isSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") { Task { await save() } }
                        .disabled(isSaving || !draft.canSubmit)
                }
            }
        }
    }

    private func save() async {
        guard !isSaving else { return }
        isSaving = true
        error = nil
        let payload = ApplicationInsert(owner: owner, draft: draft)
        do {
            let created = try await ApplicationService.shared.insert(payload)
            onAdd(created)
            dismiss()
        } catch {
            self.error = "Couldn’t confirm the save. Check your account and applications before trying again."
        }
        isSaving = false
    }
}
