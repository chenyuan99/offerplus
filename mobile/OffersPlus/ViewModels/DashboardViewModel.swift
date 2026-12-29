import Foundation
import Combine
import WidgetKit

//= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-account-continuity
//# The app SHALL restore only a supported tab and tracker rows for the authenticated account ID.
enum TrackerTab: String, Codable {
    case applications, saved, reapply

    private struct Destination: Codable {
        let owner: UUID
        let tab: TrackerTab
    }

    static func restore(owner: UUID, defaults: UserDefaults = .standard) -> Self {
        guard let data = defaults.data(forKey: "trackerDestination"),
              let destination = try? JSONDecoder().decode(Destination.self, from: data),
              destination.owner == owner else { return .applications }
        return destination.tab
    }

    func remember(owner: UUID, defaults: UserDefaults = .standard) {
        defaults.set(try? JSONEncoder().encode(Destination(owner: owner, tab: self)), forKey: "trackerDestination")
    }

    static func clear(defaults: UserDefaults = .standard) {
        defaults.removeObject(forKey: "trackerDestination")
    }
}

struct TrackerNotice: Identifiable, Equatable {
    enum Kind { case saved, interview, offer, accepted }
    let id = UUID()
    let kind: Kind

    func shouldPlayHaptic(reduceMotion: Bool) -> Bool {
        kind == .offer && !reduceMotion
    }
}

@MainActor
class DashboardViewModel: ObservableObject {
    private let account: UUID?
    private let archived: Bool

    init(archived: Bool = false, account: UUID? = nil) {
        self.account = account
        self.archived = archived
    }

    @Published var applications: [Application] = []
    @Published var isLoading = false
    @Published var error: String?
    @Published var searchText = ""
    @Published var stage: TrackerStage = .all
    var statusFilter: ApplicationStatus? {
        get { if case .one(let value) = stage { return value }; return nil }
        set { stage = newValue.map(TrackerStage.one) ?? .all }
    }

    @Published private(set) var lastRejection: Application?
    @Published private(set) var showEncouragement = false
    @Published private(set) var saving = false
    @Published private(set) var loaded = false

    @Published private(set) var notice: TrackerNotice?

    @Published private var verificationOwner: UUID?
    var needsVerification: Bool { verificationOwner != nil }
    var canAdd: Bool { !saving && !isLoading && !needsVerification }

    var needsRetry: Bool { (!loaded || error != nil) && applications.isEmpty }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-account-recovery
    //# The app SHALL show authenticated methods only and distinguish empty tracker sign-out guidance from failed read retry.
    static func accountLabel(owner: UUID, sessionOwner: UUID?, email: String?) -> String? {
        guard owner == sessionOwner else { return nil }
        if let email, !email.isEmpty { return "Signed in as \(email)" }
        return "OfferPlus account \(owner.uuidString.prefix(8))"
    }

    //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-welcome-and-first-application
    //# The iOS app SHALL greet users at sign-in and show the calm mascot only on a successfully loaded empty tracker.
    var showFirstApplication: Bool {
        loaded && !isLoading && error == nil && applications.isEmpty
    }

    func dismissNotice() {
        notice = nil
        showEncouragement = false
    }

    func dismissRejection() {
        lastRejection = nil
        showEncouragement = false
    }

    //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-confirmed-progress
    //# The iOS tracker SHALL acknowledge a confirmed creation with a wink unless rejected or unknown, and show discovery or celebration once on a confirmed edit into interview or offer.
    func didAdd(_ application: Application) {
        dismissNotice()
        guard !applications.contains(where: { $0.id == application.id }) else { return }
        if application.status != .rejected && application.status != .unknown {
            notice = TrackerNotice(kind: .saved)
        }
        clearFilters()
        guard application.is_archived != true else { return }
        applications.insert(application, at: 0)
        cacheActiveApplicationsForWidget()
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-unconfirmed-save-recovery
    //# The tracker SHALL reload the original account on leaving an unconfirmed save and offer a read-only retry if verification fails.
    func add(_ request: ApplicationInsert, using insert: (ApplicationInsert) async throws -> Application) async throws {
        guard canAdd else { throw ApplicationSaveError.rejected }
        saving = true
        defer { saving = false }
        dismissNotice()
        do {
            let row = try await insert(request)
            guard !applications.contains(where: { $0.id == row.id }) else {
                throw ApplicationSaveError.unconfirmed
            }
            didAdd(row)
        } catch ApplicationSaveError.unconfirmed {
            verificationOwner = request.owner
            throw ApplicationSaveError.unconfirmed
        }
    }

    func finishAdding() async {
        guard needsVerification else { return }
        clearFilters()
        await load()
    }

    func clearFilters() {
        statusFilter = nil
        searchText = ""
    }

    var filtered: [Application] {
        applications.filter { app in
            let matchesSearch = searchText.isEmpty
                || app.displayCompanyName.localizedCaseInsensitiveContains(searchText)
                || app.job_title.localizedCaseInsensitiveContains(searchText)
            let matchesStatus = stage.includes(app.status)
            return matchesSearch && matchesStatus
        }
    }

    var stats: Stats { Stats(rows: applications) }

    func load() async {
        guard !saving && !isLoading else { return }
        dismissNotice()
        isLoading = true
        error = nil
        do {
            let service = ApplicationService.shared
            if let owner = account ?? verificationOwner {
                guard try await service.sessionOwner() == owner else { throw URLError(.userAuthenticationRequired) }
            }
            let rows = try await service.fetchAll(archived: archived)
            if let owner = account ?? verificationOwner {
                guard try await service.sessionOwner() == owner,
                      rows.allSatisfy({ $0.user_id.flatMap(UUID.init(uuidString:)) == owner })
                else { throw URLError(.userAuthenticationRequired) }
                // A matching older row is not proof of this insert. Only refresh the list.
                verificationOwner = nil
            }
            applications = rows
            loaded = true
            if !applications.contains(where: { $0.id == lastRejection?.id && $0.status == .rejected }) {
                lastRejection = nil
            }
            if !archived { cacheActiveApplicationsForWidget() }
        } catch {
            if applications.isEmpty { loaded = false }
            if !needsVerification { self.error = "Couldn’t load applications. Try again." }
        }
        isLoading = false
    }

    private func cacheActiveApplicationsForWidget() {
        #if os(iOS)
        struct Slim: Encodable {
            let id: Int
            let company_name: String?
            let job_title: String
            let status: String
        }
        let active = applications
            .filter { [.oa, .vo, .interview].contains($0.status) }
            .prefix(20)
            .map { Slim(id: $0.id, company_name: $0.company_name, job_title: $0.job_title, status: $0.status.rawValue) }
        if let widgetOwner = account, let data = try? JSONEncoder().encode(active) {
            SharedSession.cache(data, owner: widgetOwner)
            WidgetCenter.shared.reloadAllTimelines()
        }
        #endif
    }

    func restore(_ application: Application) async {
        guard archived && !saving && !isLoading else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            try await ApplicationService.shared.restoreArchived(id: application.id)
            applications.removeAll { $0.id == application.id }
        } catch {
            self.error = "Could not restore this application. Refresh and try again."
        }
    }

    func deleteConfirmed(_ application: Application) async {
        guard !saving && !isLoading else { return }
        dismissNotice()
        saving = true
        defer { saving = false }
        do {
            try await ApplicationService.shared.delete(id: application.id)
            applications.removeAll { $0.id == application.id }
            if lastRejection?.id == application.id { lastRejection = nil }
            cacheActiveApplicationsForWidget()
        } catch {
            self.error = error.localizedDescription
        }
    }

    //= openspec/changes/integrate-owlffer-milestones/specs/transition-feedback/spec.md#requirement-ios-transitions
    //# The iOS tracker SHALL show acceptance once on a confirmed edit to accepted, keep encouragement inside the rejection undo bar and reserve success haptics for offers.
    func didSaveEdit(_ updated: Application) {
        dismissNotice()
        guard let previous = applications.first(where: { $0.id == updated.id }) else { return }
        applyEdit(updated)
        guard previous.status != .unknown, previous.status != updated.status else { return }
        switch updated.status {
        case .interview: notice = TrackerNotice(kind: .interview)
        case .offer: notice = TrackerNotice(kind: .offer)
        case .accepted: notice = TrackerNotice(kind: .accepted)
        default: break
        }
    }

    // Rejection and undo share the row update without emitting editor milestones.
    private func applyEdit(_ updated: Application) {
        guard let index = applications.firstIndex(where: { $0.id == updated.id }) else { return }
        let previous = applications[index]
        if previous.status != updated.status {
            if updated.status == .rejected && previous.status != .unknown {
                lastRejection = previous
                showEncouragement = true
            } else if lastRejection?.id == updated.id {
                lastRejection = nil
            }
        }
        applications[index] = updated
        cacheActiveApplicationsForWidget()
    }

    func reject(_ application: Application) async {
        guard application.status != .rejected && application.status != .unknown else { return }
        await change(application, to: .rejected)
    }

    func undo() async {
        guard let previous = lastRejection,
              let current = applications.first(where: { $0.id == previous.id && $0.status == .rejected })
        else { return }
        await change(current, to: previous.status)
    }

    private func change(_ application: Application, to status: ApplicationStatus) async {
        guard !saving && !isLoading else { return }
        dismissNotice()
        saving = true
        defer { saving = false }
        do {
            try await ApplicationService.shared.changeStatus(id: application.id, from: application.status, to: status)
            var updated = application
            updated.status = status
            applyEdit(updated)
        } catch {
            self.error = "Could not update this application. Refresh and try again."
        }
    }
}

//= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-tracker
//# The iOS tracker SHALL use adaptive burgundy and mint, show employer logos with initials as fallback and combine tappable stage counts with search.
enum TrackerStage: Hashable {
    case all, active, preparation, offers, one(ApplicationStatus)

    static let shortcuts: [Self] = [.all, .active, .one(.applied), .preparation, .offers, .one(.rejected)]

    var title: String {
        switch self {
        case .all: return "All"
        case .active: return "Active"
        case .preparation: return "Interview prep"
        case .offers: return "Offers"
        case .one(let status): return status.displayName
        }
    }

    func includes(_ status: ApplicationStatus) -> Bool {
        switch self {
        case .all: return true
        case .active: return [.applied, .in_progress, .interview, .oa, .vo].contains(status)
        case .preparation: return [.interview, .oa, .vo].contains(status)
        case .offers: return [.offer, .accepted].contains(status)
        case .one(let value): return value == status
        }
    }
}

struct Stats {
    private let counts: [ApplicationStatus: Int]
    init(rows: [Application]) {
        counts = rows.reduce(into: [:]) { $0[$1.status, default: 0] += 1 }
    }

    func count(_ stage: TrackerStage) -> Int {
        counts.reduce(0) { $0 + (stage.includes($1.key) ? $1.value : 0) }
    }
    var active: Int { count(.active) }
    var offers: Int { count(.offers) }
    var rejected: Int { count(.one(.rejected)) }
}
