import SwiftUI

struct TrackerTabs: View {
    @StateObject private var cooldowns: CooldownStore
    @Environment(\.scenePhase) private var phase

    @State private var selection: TrackerTab

    init(owner: UUID) {
        _selection = State(initialValue: TrackerTab.restore(owner: owner))
        _cooldowns = StateObject(wrappedValue: CooldownStore(owner: owner))
    }

    var body: some View {
        TabView(selection: $selection) {
            DashboardView(owner: cooldowns.owner).tag(TrackerTab.applications)
                .tabItem { Label("Applications", systemImage: "briefcase") }
            SavedJobsView(owner: cooldowns.owner).tag(TrackerTab.saved)
                .tabItem { Label("Saved", systemImage: "bookmark") }
            CooldownsView(store: cooldowns).tag(TrackerTab.reapply)
                .tabItem { Label("Reapply", systemImage: "calendar.badge.clock") }
        }
        .onChange(of: selection) { $0.remember(owner: cooldowns.owner) }
        .task(id: phase) { if phase == .active { await cooldowns.refresh() } }
    }
}

struct CooldownsView: View {
    @ObservedObject var store: CooldownStore
    @State private var editing: Cooldown?
    @State private var clearing: Cooldown?
    @State private var showingEditor = false

    var body: some View {
        NavigationStack {
            List {
                if store.failed {
                    Section {
                        Text("Cooldowns unavailable. Verify eligibility before applying.")
                        Button("Retry") { Task { await store.refresh() } }
                    }
                } else if let rows = store.rows {
                    if rows.isEmpty {
                        VStack(spacing: 14) {
                            Image(systemName: "calendar.badge.clock")
                                .font(.largeTitle).foregroundStyle(Color.accentColor)
                                .frame(width: 86, height: 86).background(Color("OwlMint"), in: Circle())
                            Text("Know when to reapply").font(.title2.bold())
                            Text("Track an employer’s cooldown here. Set a reminder when you know the date you can apply again.")
                                .foregroundStyle(.secondary).multilineTextAlignment(.center)
                            Button("Add cooldown", action: add).buttonStyle(.borderedProminent)
                        }.padding(.vertical, 40).frame(maxWidth: .infinity).listRowBackground(Color.clear)
                    } else {
                        Section {
                            ForEach(rows) { row in
                                cooldown(row)
                            }
                        } footer: {
                            Text("Dates follow the web tracker (UTC). Verify the employer’s policy before reapplying. Tap the bell for a reminder on this device.")
                        }
                    }
                } else {
                    ProgressView("Loading cooldowns…")
                }
            }
            .refreshable { await store.refresh() }
            .navigationTitle("Reapply")
            .toolbar {
                Button(action: add) { Label("Add cooldown", systemImage: "plus") }
                    .disabled(store.rows == nil || store.failed)
            }
            .sheet(isPresented: $showingEditor) { CooldownEditor(store: store, row: editing) }
            .confirmationDialog("Clear the cooldown for \(clearing?.companyName ?? "")?",
                                isPresented: Binding(get: { clearing != nil }, set: { if !$0 { clearing = nil } }),
                                titleVisibility: .visible, presenting: clearing) { row in
                Button("Clear cooldown", role: .destructive) { Task { await store.clear(row) } }
                Button("Cancel", role: .cancel) { clearing = nil }
            }
            .alert("Reapply", isPresented: Binding(get: { store.message != nil }, set: { if !$0 { store.message = nil } })) {
                Button("OK") { store.message = nil }
            } message: { Text(store.message ?? "") }
        }
    }

    private func add() {
        editing = nil
        showingEditor = true
    }

    private func cooldown(_ row: Cooldown) -> some View {
        let enabled = store.reminders.contains(row.reminderID(owner: store.owner))
        return HStack(spacing: 12) {
            EmployerLogo(name: row.companyName)
            VStack(alignment: .leading, spacing: 5) {
                Text(row.companyName).font(.headline)
                Text(row.label(on: Cooldown.day(Date()))).font(.subheadline.bold())
                    .foregroundStyle(Color.accentColor)
                Text(row.reason).font(.caption).lineLimit(2)
            }
            Spacer(minLength: 0)
            if row.reminderDate(now: Date()) != nil {
                Button { Task { await store.toggle(row) } } label: {
                    Label(enabled ? "Remove reminder" : "Remind me", systemImage: enabled ? "bell.fill" : "bell")
                        .labelStyle(.iconOnly).frame(width: 44, height: 44)
                }.buttonStyle(.borderless)
            }
            Menu {
                Button(row.clearedAt == nil ? "Edit cooldown" : "Restart cooldown") {
                    editing = row
                    showingEditor = true
                }
                if row.clearedAt == nil {
                    Button("Clear cooldown", role: .destructive) { clearing = row }
                }
            } label: {
                Label("Cooldown options", systemImage: "ellipsis.circle").labelStyle(.iconOnly)
                    .frame(width: 32, height: 44)
            }
        }.padding(.vertical, 4)
    }
}

private struct CooldownEditor: View {
    @Environment(\.dismiss) private var dismiss
    let store: CooldownStore
    let row: Cooldown?
    @State private var company: String
    @State private var reason: String
    @State private var notes: String
    @State private var start: Date
    @State private var end: Date
    @State private var known: Bool
    @State private var busy = false
    @State private var failed = false

    init(store: CooldownStore, row: Cooldown?) {
        self.store = store
        self.row = row
        _company = State(initialValue: row?.companyName ?? "")
        _reason = State(initialValue: row?.reason ?? "")
        _notes = State(initialValue: row?.notes ?? "")
        let first = row.flatMap { Cooldown.date($0.startsOn) } ?? Date()
        _start = State(initialValue: first)
        _end = State(initialValue: row?.eligibleOn.flatMap(Cooldown.date) ?? first)
        _known = State(initialValue: row?.eligibleOn != nil)
    }

    private var employer: String { company.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var source: String { reason.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var duplicate: Bool {
        row == nil && (store.rows ?? []).contains { $0.companyName.caseInsensitiveCompare(employer) == .orderedSame }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("Employer") {
                    TextField("Company", text: $company).disabled(row != nil)
                    if duplicate { Text("This employer is already listed. Edit its cooldown instead.").foregroundStyle(.secondary) }
                    TextField("Reason or source", text: $reason, axis: .vertical)
                }
                Section {
                    DatePicker("Start date", selection: $start, displayedComponents: .date)
                        .onChange(of: start) { if $0 > end { end = $0 } }
                    Toggle("I know the eligible date", isOn: $known)
                    if known {
                        DatePicker("Eligible on", selection: $end, in: Cooldown.calendar.startOfDay(for: start)...,
                                   displayedComponents: .date)
                    }
                } footer: {
                    Text(known ? "After saving, use the bell on Reapply to set a reminder." :
                            "Leave this off until the employer confirms a date. The cooldown stays blocked once it starts.")
                }
                Section("Notes") { TextField("Optional notes", text: $notes, axis: .vertical).lineLimit(2...6) }
                if failed { Text("Couldn’t save this cooldown. Check your connection and try again.").foregroundStyle(.red) }
            }
            .environment(\.timeZone, Cooldown.calendar.timeZone)
            .navigationTitle(row == nil ? "Add cooldown" : "Update cooldown")
            .navigationBarTitleDisplayMode(.inline)
            .interactiveDismissDisabled(busy)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .disabled(duplicate || !(1...300).contains(employer.count) || !(1...2000).contains(source.count)
                                  || notes.count > 10000 || (known && Cooldown.day(end) < Cooldown.day(start)))
                }
            }
            .disabled(busy)
        }
    }

    private func save() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await store.save(CooldownUpdate(userID: store.owner, companyName: employer,
                                               startsOn: Cooldown.day(start), eligibleOn: known ? Cooldown.day(end) : nil,
                                               reason: source, notes: notes))
            dismiss()
        } catch { failed = true }
    }
}
