import SwiftUI
import Supabase
import UniformTypeIdentifiers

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
    @State private var event: ResumeConfirmation.Event?

    var body: some View {
        ScrollView {
            if let text {
                if let date = event?.occurredOn { Text(date).foregroundStyle(.secondary) }
                if let event, let name = event.fileName, let checksum = event.checksum {
                    OriginalExport(application: application, event: event, name: name)
                    Text("SHA-256 · " + checksum).font(.caption).textSelection(.enabled)
                } else {
                    Text("Text only · No confirmed original file").foregroundStyle(.secondary)
                }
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
            let event: ResumeConfirmation.Event?
            enum CodingKeys: String, CodingKey {
                case version = "resume_versions"
                case event = "resume_events"
            }
        }
        failed = false
        do {
            guard let owner = application.user_id else { throw URLError(.userAuthenticationRequired) }
            let row: Row = try await supabase.from("resume_confirmations")
                .select("resume_versions(resume_text),resume_events(id,file_name,checksum,occurred_on)").eq("user_id", value: owner)
                .eq("application_id", value: application.id).eq("resume_version_id", value: version.id)
                .single().execute().value
            event = row.event
            text = row.version.resumeText
        } catch { failed = true }
    }
}

private struct OriginalExport: View {
    let application: Application
    let event: ResumeConfirmation.Event
    let name: String
    @State private var original: OriginalFile?
    @State private var exporting = false
    @State private var loading = false
    @State private var failed = false

    var body: some View {
        Button("Save original · " + name) { Task { await download() } }
            .disabled(loading)
            .fileExporter(isPresented: $exporting, document: original,
                          contentType: name.lowercased().hasSuffix(".pdf") ? .pdf : .wordDocument,
                          defaultFilename: (name as NSString).lastPathComponent) { result in
                original = nil
                if case .failure = result { failed = true }
            }
        if failed { Text("Unable to verify or save original. Retry.").foregroundStyle(.secondary) }
    }

    private func download() async {
        struct Row: Decodable { let document: String }
        loading = true
        failed = false
        defer { loading = false }
        do {
            guard let owner = application.user_id else { throw URLError(.userAuthenticationRequired) }
            let row: Row = try await supabase.from("resume_events").select("document")
                .eq("user_id", value: owner).eq("application_id", value: application.id)
                .eq("id", value: event.id).single().execute().value
            guard let data = event.verifiedOriginal(row.document) else { throw URLError(.cannotDecodeRawData) }
            original = OriginalFile(data: data)
            exporting = true
        } catch { failed = true }
    }
}

private extension UTType {
    static let wordDocument = UTType(filenameExtension: "docx") ?? .data
}

private struct OriginalFile: FileDocument {
    static var readableContentTypes: [UTType] { [.pdf, .wordDocument] }
    let data: Data

    init(data: Data) { self.data = data }
    init(configuration _: ReadConfiguration) throws { throw CocoaError(.fileReadUnsupportedScheme) }
    func fileWrapper(configuration _: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}
