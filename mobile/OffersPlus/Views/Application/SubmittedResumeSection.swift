import SwiftUI
import Supabase

struct SubmittedResumeSection: View {
    let application: Application
    @State private var state = ResumeConfirmation.State.loading

    var body: some View {
        Section("Submitted resume") {
            switch state {
            case .loading: ProgressView("Checking submission…")
            case .unavailable:
                Button("Submission unavailable. Retry") { Task { await load() } }
            case .unconfirmed:
                Label("No confirmed submission", systemImage: "doc")
                    .foregroundStyle(.secondary)
            case .confirmed(let version):
                NavigationLink {
                    SubmittedResumeView(version: version, application: application)
                } label: {
                    Label(version.name, systemImage: "doc.text.fill")
                }
            }
        }.task(id: application.id) { await load() }
    }

    private func load() async {
        guard let owner = application.user_id else { state = .unavailable; return }
        state = .loading
        let rows: [ResumeConfirmation]? = try? await supabase.from("resume_confirmations")
            .select("resume_versions(id,name)").eq("user_id", value: owner)
            .eq("application_id", value: application.id).execute().value
        state = ResumeConfirmation.State(rows: rows)
    }
}

private struct SubmittedResumeView: View {
    let version: ResumeConfirmation.Version
    let application: Application
    @State private var text: String?
    @State private var failed = false

    var body: some View {
        ScrollView {
            if let text {
                Text(text).frame(maxWidth: .infinity, alignment: .leading).textSelection(.enabled).padding()
            } else if failed {
                Button("Resume unavailable. Retry") { Task { await load() } }
            } else {
                ProgressView("Loading submitted resume…")
            }
        }
        .navigationTitle(version.name)
        .task { await load() }
    }

    private func load() async {
        struct Content: Decodable {
            let resumeText: String
            enum CodingKeys: String, CodingKey { case resumeText = "resume_text" }
        }
        struct Row: Decodable {
            let version: Content
            enum CodingKeys: String, CodingKey { case version = "resume_versions" }
        }
        failed = false
        do {
            guard let owner = application.user_id else { throw URLError(.userAuthenticationRequired) }
            let row: Row = try await supabase.from("resume_confirmations")
                .select("resume_versions(resume_text)").eq("user_id", value: owner)
                .eq("application_id", value: application.id).eq("resume_version_id", value: version.id)
                .single().execute().value
            text = row.version.resumeText
        } catch { failed = true }
    }
}
