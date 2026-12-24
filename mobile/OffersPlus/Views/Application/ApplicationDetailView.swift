import SwiftUI

struct ApplicationDetailView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var application: Application
    @State private var isSaving = false
    @State private var error: String?

    private let originalStatus: ApplicationStatus
    let onSave: (Application) -> Void

    init(application: Application, onSave: @escaping (Application) -> Void) {
        _application = State(initialValue: application)
        originalStatus = application.status
        self.onSave = onSave
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Company") {
                    TextField("Company name", text: Binding(
                        get: { application.company_name ?? "" },
                        set: { application.company_name = $0.isEmpty ? nil : $0 }
                    ))
                    if let link = application.company_link, let url = webLink(link) {
                        Link(url.host ?? link, destination: url)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                }

                Section("Role") {
                    TextField("Job title", text: $application.job_title)
                    if let link = application.job_link, let url = webLink(link) {
                        Link("View posting", destination: url)
                            .font(.caption)
                    }
                }

                Section("Status") {
                    Picker("Status", selection: $application.status) {
                        ForEach(ApplicationStatus.allCases) { status in
                            Text(status.displayName).tag(status)
                        }
                    }
                    .pickerStyle(.menu)
                }

                SubmittedResumeSection(application: application)

                Section("Notes") {
                    TextEditor(text: Binding(
                        get: { application.notes ?? "" },
                        set: { application.notes = $0.isEmpty ? nil : $0 }
                    ))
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
            .navigationTitle(application.displayCompanyName)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }.disabled(isSaving)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .disabled(isSaving)
                }
            }
        }
    }

    private func webLink(_ input: String) -> URL? {
        guard let url = URL(string: input), let scheme = url.scheme?.lowercased(),
              ["http", "https"].contains(scheme), url.host != nil,
              url.user == nil, url.password == nil else { return nil }
        return url
    }

    private func save() async {
        guard !isSaving else { return }
        isSaving = true
        error = nil
        do {
            let update = ApplicationUpdate(
                job_title: application.job_title,
                company_name: application.company_name,
                status: application.status,
                notes: application.notes
            )
            let saved = try await ApplicationService.shared.update(
                id: application.id, from: originalStatus, update
            )
            onSave(saved)
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
        isSaving = false
    }
}
