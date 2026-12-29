import SwiftUI
import UIKit

//= openspec/changes/improve-ios-tracker/specs/improve-ios-tracker/spec.md#requirement-tracker-actions
//# The iOS tracker SHALL confirm deletion, support undo after rejection and distinguish empty lists from filtered results.
//= openspec/changes/integrate-owlffer-milestones/specs/transition-feedback/spec.md#requirement-ios-transitions
//# The iOS tracker SHALL show acceptance once on a confirmed edit to accepted, keep encouragement inside the rejection undo bar and reserve success haptics for offers.
struct DashboardView: View {
    let owner: UUID
    @EnvironmentObject private var authState: AuthState
    @EnvironmentObject private var recovery: ApplicationRecovery
    @State private var reviewing: ApplicationRecovery.Entry?
    @State private var showingArchive = false
    @State private var showingSettings = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @StateObject private var vm: DashboardViewModel

    init(owner: UUID) {
        self.owner = owner
        _vm = StateObject(wrappedValue: DashboardViewModel(account: owner))
    }
    @State private var showingAddSheet = false
    @State private var selectedApp: Application?

    @State private var deletion: Application?

    private func applicationForm(_ entry: ApplicationRecovery.Entry? = nil) -> some View {
        AddApplicationView(owner: owner, restoring: entry) { request in
            try await vm.add(request, using: ApplicationService.shared.insert)
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                if vm.loaded && !vm.applications.isEmpty && !vm.needsVerification {
                    StatsView(stats: vm.stats, stage: $vm.stage)
                        .padding(.bottom, 4)
                }

                List {
                    ForEach(recovery.drafts(for: owner)) { entry in
                        Button {
                            reviewing = entry
                        } label: {
                            VStack(alignment: .leading) {
                                Text(entry.action)
                                Text(entry.title)
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                        .disabled(!vm.canAdd || !vm.loaded)
                        .swipeActions(allowsFullSwipe: false) {
                            Button("Discard draft", role: .destructive) {
                                recovery.discard(entry.id, owner: owner)
                            }
                        }
                    }

                    //= openspec/changes/animate-application-loading/specs/tracker-loading/spec.md#requirement-loading-applications
                    //# The web and iOS trackers SHALL pair the waiting owl with loading text while fetching applications and remove the loader on success or failure.
                    if vm.isLoading {
                        VStack(spacing: 12) {
                            OwlfferLoadingPose(isLoading: true, idleMood: nil, size: 72)
                            Text("Loading applications…")
                                .foregroundStyle(.secondary)
                        }
                        .frame(maxWidth: .infinity)
                        .padding(.vertical)
                        .listRowSeparator(.hidden)
                    } else if vm.needsVerification {
                        Text("Couldn’t refresh applications. Retry to check your saved roles.")
                        Button("Retry refresh") { Task { await vm.load() } }
                    } else if vm.needsRetry {
                        Button("Retry loading applications") { Task { await vm.load() } }
                    } else if vm.showFirstApplication {
                        VStack(alignment: .leading, spacing: 12) {
                            OwlfferView(mood: .calm, size: 72)
                            Text("No applications yet").font(.headline)
                            Text("Add a role to track its progress here.")
                            Button("Add application") {
                                vm.clearFilters()
                                showingAddSheet = true
                            }.buttonStyle(.borderedProminent).disabled(!vm.canAdd)
                            if let label = DashboardViewModel.accountLabel(
                                owner: owner, sessionOwner: authState.sessionOwner, email: authState.email
                            ) {
                                Text(label).privacySensitive()
                            }
                            Text("Expected saved applications? Sign out and try your original sign-in method.")
                            Button("Sign out") {
                                Task {
                                    do { try await authState.signOut() }
                                    catch { vm.error = "Couldn’t sign out. Try again." }
                                }
                            }.buttonStyle(.bordered).controlSize(.large)
                        }.padding(.vertical)
                    } else if vm.filtered.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("No matching applications").font(.headline)
                            Button("Clear search and filters") { vm.clearFilters() }
                        }.padding(.vertical)
                    } else {
                        if vm.stage == .all && vm.searchText.isEmpty && vm.stats.count(.preparation) > 0 {
                            PreparationBanner(count: vm.stats.count(.preparation)) { vm.stage = .preparation }
                                .listRowInsets(EdgeInsets(top: 4, leading: 16, bottom: 6, trailing: 16))
                                .listRowSeparator(.hidden)
                        }
                        ForEach(vm.filtered) { app in
                            Button {
                                vm.dismissNotice()
                                selectedApp = app
                            } label: {
                                ApplicationRow(application: app).contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                                Button { deletion = app } label: {
                                    Label("Delete", systemImage: "trash")
                                }.tint(.red)
                            }
                            .swipeActions(edge: .leading, allowsFullSwipe: false) {
                                if app.status != .rejected && app.status != .unknown {
                                    Button { Task { await vm.reject(app) } } label: {
                                        Label("Reject", systemImage: "xmark.circle")
                                    }.tint(.orange)
                                }
                            }
                            .disabled(vm.saving)
                        }
                    }
                }
                .listStyle(.plain)
                .searchable(text: $vm.searchText, placement: .navigationBarDrawer(displayMode: .automatic), prompt: "Search company or title")
                .refreshable { await vm.load() }
            }
            .safeAreaInset(edge: .top) {
                if let notice = vm.notice, !showingAddSheet, selectedApp == nil {
                    noticeBanner(notice).id(notice.id)
                }
            }
            .onChange(of: vm.notice) { notice in
                if notice?.shouldPlayHaptic(reduceMotion: reduceMotion) == true {
                    UINotificationFeedbackGenerator().notificationOccurred(.success)
                }
            }
            .safeAreaInset(edge: .bottom) {
                if let previous = vm.lastRejection {
                    HStack {
                        if vm.showEncouragement && selectedApp == nil {
                            OwlfferView(mood: .encouragement, size: 36).id(previous.id)
                        }
                        Text("Rejected · \(previous.job_title) at \(previous.displayCompanyName)")
                            .font(.callout).lineLimit(2)
                        Spacer()
                        Button("Undo") { Task { await vm.undo() } }.disabled(vm.saving || vm.isLoading)
                        Button { vm.dismissRejection() } label: {
                            Label("Dismiss", systemImage: "xmark").labelStyle(.iconOnly)
                        }
                    }.padding().background(.regularMaterial)
                }
            }
            .confirmationDialog("Delete application?", isPresented: Binding(
                get: { deletion != nil },
                set: { if !$0 { deletion = nil } }
            ), titleVisibility: .visible, presenting: deletion) { app in
                Button("Delete", role: .destructive) { Task { await vm.deleteConfirmed(app) } }
                Button("Cancel", role: .cancel) { deletion = nil }
            } message: { app in
                Text("\(app.job_title) at \(app.displayCompanyName) will be permanently removed.")
            }
            .navigationTitle("Applications")
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Menu {
                        Button { showingArchive = true } label: {
                            Label("View archive", systemImage: "archivebox")
                        }.disabled(vm.isLoading || vm.saving)
                        Divider()
                        Button("All") { vm.stage = .all }
                        Button("Active") { vm.stage = .active }
                        Button("Interview prep") { vm.stage = .preparation }
                        Button("Offers") { vm.stage = .offers }
                        Divider()
                        ForEach(ApplicationStatus.allCases) { status in
                            Button(status.displayName) { vm.statusFilter = status }
                        }
                    } label: {
                        Label(
                            vm.stage == .all ? "Filter" : vm.stage.title,
                            systemImage: "line.3.horizontal.decrease.circle"
                        )
                    }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    HStack {
                        Button {
                            vm.dismissNotice()
                            showingAddSheet = true
                        } label: {
                            Label("Add application", systemImage: "plus")
                        }.disabled(!vm.canAdd)
                        Button { showingSettings = true } label: {
                            Label("Settings", systemImage: "person.crop.circle")
                        }
                    }
                }
            }
            .sheet(isPresented: $showingArchive, onDismiss: { Task { await vm.load() } }) {
                ApplicationArchiveView(owner: owner)
            }
            .sheet(isPresented: $showingSettings) { SettingsView().environmentObject(authState) }
            .sheet(isPresented: $showingAddSheet, onDismiss: { Task { await vm.finishAdding() } }) {
                applicationForm()
            }
            .sheet(item: $reviewing, onDismiss: { Task { await vm.finishAdding() } }) { entry in
                applicationForm(entry)
            }
            .sheet(item: $selectedApp) { app in
                ApplicationDetailView(application: app) { updated in
                    vm.didSaveEdit(updated)
                }
            }
            .alert("Error", isPresented: .constant(vm.error != nil)) {
                Button("OK") { vm.error = nil }
            } message: {
                Text(vm.error ?? "")
            }
        }
        .task { await vm.load() }
    }

    private func noticeBanner(_ notice: TrackerNotice) -> some View {
        HStack(spacing: 12) {
            switch notice.kind {
            case .saved:
                OwlfferView(mood: .wink, size: 44)
                Text("Application saved")
            case .interview:
                OwlfferView(mood: .discovery, size: 48)
                Text("Interview added")
            case .offer:
                OwlfferView(mood: .celebration, size: 64)
                Text("You got the offer!")
            case .accepted:
                OwlfferView(mood: .accepted, size: 64)
                Text("Offer accepted. Congratulations!")
            }
            Spacer()
            Button { vm.dismissNotice() } label: {
                Label("Dismiss feedback", systemImage: "xmark")
                    .labelStyle(.iconOnly)
                    .frame(width: 44, height: 44)
            }
        }
        .font(.headline)
        .padding(.leading)
        .padding(.vertical, 6)
        .background(.regularMaterial)
        .task {
            try? await Task.sleep(for: .seconds(5))
            guard !Task.isCancelled, vm.notice?.id == notice.id else { return }
            vm.dismissNotice()
        }
    }
}

private struct ApplicationArchiveView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var vm: DashboardViewModel

    init(owner: UUID) {
        _vm = StateObject(wrappedValue: DashboardViewModel(archived: true, account: owner))
    }

    var body: some View {
        NavigationStack {
            List {
                Text("Applications move here after three months without a response. Restored applications stay on your main list.")
                    .font(.callout).foregroundStyle(.secondary)
                if vm.isLoading {
                    ProgressView("Loading archive…")
                } else if vm.needsRetry {
                    Button("Retry loading archive") { Task { await vm.load() } }
                } else if vm.filtered.isEmpty {
                    Text(vm.applications.isEmpty ? "No archived applications" : "No matching applications")
                } else {
                    ForEach(vm.filtered) { app in
                        VStack(alignment: .leading, spacing: 8) {
                            ApplicationRow(application: app)
                            if let notes = app.notes, !notes.isEmpty { Text(notes).font(.callout) }
                            Button("Restore") { Task { await vm.restore(app) } }
                                .buttonStyle(.bordered).disabled(vm.saving)
                        }
                    }
                }
            }
            .navigationTitle("Archive")
            .searchable(text: $vm.searchText, prompt: "Search company or title")
            .refreshable { await vm.load() }
            .toolbar { Button("Done") { dismiss() }.disabled(vm.saving) }
            .interactiveDismissDisabled(vm.saving)
            .alert("Error", isPresented: .constant(vm.error != nil)) {
                Button("OK") { vm.error = nil }
            } message: { Text(vm.error ?? "") }
        }
        .task { await vm.load() }
    }
}
