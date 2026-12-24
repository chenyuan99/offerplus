import SwiftUI
import Supabase

struct SavedJobsView: View {
    let owner: UUID
    @Environment(\.scenePhase) private var phase
    @State private var jobs: [SavedRole]?
    @State private var adding = false
    @State private var failed = false
    @State private var search = ""
    @State private var request = UUID()

    private var matches: [SavedRole] {
        (jobs ?? []).filter { search.isEmpty || $0.company_name.localizedCaseInsensitiveContains(search)
            || $0.job_title.localizedCaseInsensitiveContains(search) }
    }

    var body: some View {
        NavigationStack {
            List {
                if failed {
                    Button("Couldn’t load saved jobs. Retry") { Task { await refresh() } }
                } else if jobs == nil {
                    ProgressView("Loading saved jobs…")
                } else if jobs?.isEmpty == true {
                    VStack(spacing: 12) {
                        OwlfferView(mood: .calm, size: 88)
                        Text("Save a job for later").font(.title2.bold())
                        Text("Share a listing to OfferPlus from Safari or LinkedIn, or save a link here. Jobs saved in Chrome appear here too.")
                            .multilineTextAlignment(.center).foregroundStyle(.secondary)
                        Button("Add a job") { adding = true }.buttonStyle(.borderedProminent)
                    }
                    .frame(maxWidth: .infinity).padding(.vertical, 40).listRowSeparator(.hidden)
                } else if matches.isEmpty {
                    Text("No matching jobs")
                }
                ForEach(matches) { job in
                    HStack(spacing: 12) {
                        EmployerLogo(name: job.company_name)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(job.company_name).font(.headline)
                            Text(job.job_title).font(.subheadline)
                            if job.application_id != nil {
                                Label("In applications", systemImage: "checkmark.circle").font(.caption)
                            }
                        }
                        Spacer()
                        if let url = Listing.safeLink(job.job_url) {
                            Link(destination: url) {
                                Label("Open listing", systemImage: "arrow.up.right").labelStyle(.iconOnly)
                                    .frame(width: 44, height: 44)
                            }
                        }
                    }.padding(.vertical, 6)
                }
            }
            .listStyle(.plain)
            .navigationTitle("Saved Jobs")
            .searchable(text: $search, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search saved jobs")
            .toolbar {
                Button { adding = true } label: { Label("Save a job", systemImage: "plus") }
            }
            .sheet(isPresented: $adding, onDismiss: { Task { await refresh() } }) {
                SaveRoleView(owner: owner, cancel: { adding = false }, save: { listing in
                    try await supabase.rpc("tailor_listing", params: listing).execute().value
                }, finished: { search = ""; adding = false }, link: "")
            }
            .refreshable { await refresh() }
            .task(id: phase) { if phase == .active { await refresh() } }
        }
    }

    @MainActor private func refresh() async {
        let id = UUID()
        request = id
        do {
            let rows: [SavedRole] = try await supabase.from("saved_jobs")
                .select("id,company_name,job_title,job_url,application_id")
                .eq("user_id", value: owner).order("created_at", ascending: false).execute().value
            guard request == id else { return }
            jobs = rows
            failed = false
        } catch {
            if request == id && !Task.isCancelled { failed = true }
        }
    }
}
