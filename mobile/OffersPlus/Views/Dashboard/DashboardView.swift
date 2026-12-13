import SwiftUI

//= openspec/changes/improve-ios-tracker/specs/improve-ios-tracker/spec.md#requirement-tracker-actions
//# The iOS tracker SHALL confirm deletion, support undo after rejection and distinguish empty lists from filtered results.
struct DashboardView: View {
    @EnvironmentObject var authState: AuthState
    @StateObject private var vm = DashboardViewModel()
    @State private var showingAddSheet = false
    @State private var selectedApp: Application?

    @State private var deletion: Application?

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                StatsView(stats: vm.stats)
                    .padding(.vertical, 12)

                List {
                    if vm.isLoading {
                        ProgressView()
                            .frame(maxWidth: .infinity)
                            .listRowSeparator(.hidden)
                    } else if !vm.loaded {
                        Button("Retry loading applications") { Task { await vm.load() } }
                    } else if vm.applications.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("No applications yet").font(.headline)
                            Text("Add a role to track its progress here.")
                            Button("Add application") {
                                vm.clearFilters()
                                showingAddSheet = true
                            }.buttonStyle(.borderedProminent)
                        }.padding(.vertical)
                    } else if vm.filtered.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("No matching applications").font(.headline)
                            Button("Clear search and filters") { vm.clearFilters() }
                        }.padding(.vertical)
                    } else {
                        ForEach(vm.filtered) { app in
                            Button { selectedApp = app } label: {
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
                .searchable(text: $vm.searchText, prompt: "Search company or title")
                .refreshable { await vm.load() }
            }
            .safeAreaInset(edge: .bottom) {
                if let previous = vm.lastRejection {
                    HStack {
                        Text("Rejected · \(previous.job_title) at \(previous.displayCompanyName)")
                            .font(.callout).lineLimit(2)
                        Spacer()
                        Button("Undo") { Task { await vm.undo() } }.disabled(vm.saving || vm.isLoading)
                        Button { vm.lastRejection = nil } label: {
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
                        Button("All") { vm.statusFilter = nil }
                        Divider()
                        ForEach(ApplicationStatus.allCases) { status in
                            Button(status.displayName) { vm.statusFilter = status }
                        }
                    } label: {
                        Label(
                            vm.statusFilter?.displayName ?? "Filter",
                            systemImage: "line.3.horizontal.decrease.circle"
                        )
                    }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    HStack {
                        Button {
                            Task { await vm.load() }
                        } label: {
                            Label("Refresh", systemImage: "arrow.clockwise")
                        }
                        Button {
                            showingAddSheet = true
                        } label: {
                            Label("Add application", systemImage: "plus")
                        }
                        Menu {
                            Button("Sign out", role: .destructive) {
                                Task {
                                    do { try await authState.signOut() }
                                    catch { vm.error = error.localizedDescription }
                                }
                            }
                        } label: {
                            Label("Account", systemImage: "person.crop.circle")
                        }
                    }
                }
            }
            .sheet(isPresented: $showingAddSheet) {
                AddApplicationView { newApp in
                    vm.clearFilters()
                    vm.applications.insert(newApp, at: 0)
                }
            }
            .sheet(item: $selectedApp) { app in
                ApplicationDetailView(application: app) { updated in
                    vm.applyEdit(updated)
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
}
