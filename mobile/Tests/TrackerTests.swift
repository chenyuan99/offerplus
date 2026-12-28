import Foundation

// In-memory service for the standalone macOS tests. The iOS build uses Supabase.
@MainActor
final class ApplicationService {
    static let shared = ApplicationService()
    var rows: [Application] = []
    var fail = false
    var onFetch: (() -> Void)?

    var archive: [Application] = []

    func restoreArchived(id: Int) async throws {
        guard !fail, let index = archive.firstIndex(where: { $0.id == id })
        else { throw URLError(.badServerResponse) }
        rows.append(archive.remove(at: index))
    }

    func fetchAll(archived: Bool) async throws -> [Application] {
        onFetch?()
        if fail { throw URLError(.notConnectedToInternet) }
        return archived ? archive : rows
    }

    func delete(id: Int) async throws {
        if fail { throw URLError(.notConnectedToInternet) }
        rows.removeAll { $0.id == id }
    }

    func changeStatus(id: Int, from old: ApplicationStatus, to new: ApplicationStatus) async throws {
        guard !fail, let index = rows.firstIndex(where: { $0.id == id && $0.status == old })
        else { throw URLError(.badServerResponse) }
        rows[index].status = new
    }
}

@main
@MainActor
struct TrackerTests {
    //= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-tracker
    //# The iOS tracker SHALL use adaptive burgundy and mint, show employer logos with initials as fallback and combine tappable stage counts with search.
    static func filtersAndLogos() {
        let vm = DashboardViewModel()
        vm.applications = [ApplicationStatus.accepted, .offer, .interview, .vo, .oa].enumerated().map {
            Application(id: $0.offset, user_id: nil, job_title: "Engineer", company_name: $0.offset == 1 ? "B" : "Acme",
                        status: $0.element, date_applied: "2026-01-01", created_at: "", updated_at: "")
        }
        vm.stage = .offers
        vm.searchText = "acme"
        precondition(vm.stats.offers == 2 && vm.filtered.map(\.id) == [0])
        vm.stage = .preparation
        precondition(vm.filtered.count == 3 && vm.stats.active == 3)
        vm.clearFilters()
        precondition(vm.filtered.count == 5)
        precondition(EmployerMark.initials("Acme Labs") == "AL")
        func mark(_ host: String) -> URL? {
            var site = URLComponents()
            site.scheme = "https"
            site.host = host
            site.queryItems = [URLQueryItem(name: "private", value: "yes")]
            return EmployerMark.logo(name: "Acme", website: site.url?.absoluteString, token: "pk_test")
        }
        let url = mark("jobs.acme.com")
        precondition(url?.lastPathComponent == "acme.com" && url?.absoluteString.contains("private") == false)
        precondition(mark("jobs.lever.co")?.pathComponents.suffix(2) == ["name", "Acme"])
        precondition(EmployerMark.logo(name: "a@b.com", website: nil, token: "pk_test") == nil)
    }

    //= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-sharing
    //# The iOS targets SHALL use shared Keychain credentials and isolate cached applications by account.
    static func snapshotIsolation() {
        let owner = UUID()
        let snapshot = SharedSession.Snapshot(owner: owner, rows: Data([1]))
        precondition(snapshot.data(for: owner) == Data([1]))
        precondition(snapshot.data(for: UUID()) == nil && snapshot.data(for: nil) == nil)
    }

    //= openspec/changes/prepare-ios-store/specs/store-accounts/spec.md#requirement-access
    //# The iOS app SHALL offer native Apple sign-in and require explicit confirmation in account settings before requesting deletion.
    static func accountControls() {
        let current = LoginProviders(external: ["apple": false, "google": true])
        precondition(current.google && !current.apple && !current.github)
        let enabled = LoginProviders(external: ["apple": true, "github": true])
        precondition(enabled.apple && enabled.github)
        let first = AppleChallenge()
        precondition(first.hash.count == 64 && first.hash != AppleChallenge().hash)
        let id = UUID()
        precondition(DeletionRequest(owner: nil, confirmation: "DELETE") == nil)
        precondition(DeletionRequest(owner: id, confirmation: "DELET") == nil)
        precondition(DeletionRequest(owner: id, confirmation: "DELETE")?.owner == id)
        for link in [OfferPlusLinks.privacy, OfferPlusLinks.support, OfferPlusLinks.terms] {
            precondition(link.scheme == "https" && link.host == "www.offerplus.io")
            precondition(link.pathComponents.count == 2 && link.query == nil && link.fragment == nil)
        }
        precondition(OfferPlusLinks.privacy.lastPathComponent == "privacy")
        precondition(OfferPlusLinks.support.lastPathComponent == "support")
        precondition(OfferPlusLinks.terms.lastPathComponent == "terms")
    }

    static func archive() async {
        let service = ApplicationService.shared
        let role = Application(id: 28, user_id: nil, job_title: "Engineer", status: .applied,
                               date_applied: "2020-01-05", notes: "Keep", created_at: "", updated_at: "")
        service.rows = []
        service.archive = [role]
        service.fail = false
        let current = DashboardViewModel()
        let archive = DashboardViewModel(archived: true)
        await current.load()
        await archive.load()
        var backdated = role
        backdated.is_archived = true
        current.didAdd(backdated)
        precondition(current.stats.active == 0 && archive.filtered.first?.id == role.id)
        service.fail = true
        await archive.restore(role)
        precondition(archive.error != nil && archive.filtered.count == 1)
        service.fail = false
        await archive.restore(role)
        await archive.load()
        await current.load()
        precondition(archive.filtered.isEmpty && current.stats.active == 1 && current.filtered.first?.notes == "Keep")
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-owned-submission
    //# The iOS tracker SHALL submit an application with the authenticated owner's UUID, status, selected date and notes.
    static func applicationPayload() throws {
        let owner = UUID()
        guard let day = DateComponents(calendar: Calendar(identifier: .gregorian), timeZone: .current,
                                 year: 2026, month: 12, day: 23).date else { preconditionFailure("Invalid test date") }
        let payload = ApplicationInsert(owner: owner, jobTitle: "Engineer", companyName: "Synthetic",
                                        jobLink: "", companyLink: "", status: .applied,
                                        dateApplied: day, notes: "Synthetic notes")
        let data = try JSONEncoder().encode(payload)
        let fields = try JSONDecoder().decode([String: String].self, from: data)
        precondition(fields["user_id"] == owner.uuidString, "Missing or incorrect application owner")
        precondition(fields["status"] == "applied" && fields["date_applied"] == "2026-12-23")
        precondition(fields["notes"] == "Synthetic notes")
        precondition(fields["job_title"] == "Engineer" && fields["company_name"] == "Synthetic")
        precondition(fields["job_link"] == nil && fields["company_link"] == nil)

        let linked = ApplicationInsert(owner: owner, jobTitle: "Engineer", companyName: "Synthetic",
                                       jobLink: "https://example.org/jobs", companyLink: "https://example.org",
                                       status: .applied, dateApplied: day, notes: "")
        let links = try JSONDecoder().decode([String: String].self, from: JSONEncoder().encode(linked))
        precondition(links["job_link"] == linked.jobLink && links["company_link"] == linked.companyLink)
        precondition(links["notes"] == nil)
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-account-continuity
    //# The iOS tracker SHALL submit and acknowledge a new application only for the account that opened the form.
    static func applicationSession() async throws {
        let owner = UUID()
        let other = UUID()
        let draft = ApplicationInsert(owner: owner, jobTitle: "Engineer", companyName: "Synthetic",
                                      jobLink: "", companyLink: "", status: .applied,
                                      dateApplied: Date(), notes: "Keep on retry")
        var session: UUID?
        var attempts = 0
        func save(returning rowOwner: UUID?, switchTo next: UUID? = nil, fail: Bool = false) async throws -> Application {
            try await draft.submit(sessionOwner: {
                guard let session else { throw URLError(.userAuthenticationRequired) }
                return session
            }) { request in
                attempts += 1
                precondition(request.owner == owner && request.notes == "Keep on retry")
                if fail { throw URLError(.notConnectedToInternet) }
                if let next { session = next }
                return Application(id: 1, user_id: rowOwner?.uuidString.lowercased(), job_title: request.jobTitle,
                                   status: request.status, date_applied: request.dateApplied, notes: request.notes,
                                   created_at: "", updated_at: "")
            }
        }

        let signedOut = try? await save(returning: owner)
        session = other
        let switched = try? await save(returning: owner)
        precondition(signedOut == nil && switched == nil && attempts == 0)

        session = owner
        let stale = try? await save(returning: owner, switchTo: other)
        session = owner
        let foreign = try? await save(returning: other)
        let missing = try? await save(returning: nil)
        precondition(stale == nil && foreign == nil && missing == nil && attempts == 3)

        let failed = try? await save(returning: owner, fail: true)
        precondition(failed == nil && attempts == 4)
        let saved = try await save(returning: owner)
        precondition(saved.notes == draft.notes && saved.status == .applied && attempts == 5)
    }

    static func main() async throws {
        try applicationPayload()
        try await applicationSession()
        snapshotIsolation()
        accountControls()
        filtersAndLogos()
        login()
        await loading()
        await tracker()
        await feedback()
        await transitions()
        await archive()
        print("Tracker and sign-in tests passed")
    }

    //= openspec/changes/improve-ios-tracker/specs/improve-ios-tracker/spec.md#requirement-account-access
    //# The iOS login screen SHALL support passwordless email and GitHub alongside password and Google.
    static func login() {
        precondition(LoginMethod.allCases.count == 4)
        precondition(LoginMethod.google.available(email: "", password: ""))
        precondition(LoginMethod.github.available(email: "", password: ""))
        precondition(!LoginMethod.password.available(email: "user@example.org", password: ""))
        precondition(LoginMethod.email.available(email: "user@example.org", password: ""))
        guard let callback = LoginMethod.callback,
              var components = URLComponents(url: callback, resolvingAgainstBaseURL: false)
        else { preconditionFailure("Invalid sign-in callback configuration") }
        var expected = URLComponents()
        expected.scheme = "io.offerplus"
        expected.host = "login-callback"
        precondition(components == expected)
        let sample = URLQueryItem(name: "code", value: "sample")
        components.queryItems = [sample]
        precondition(components.url.flatMap(LoginMethod.emailCode) == sample.value)
        components.queryItems = [URLQueryItem(name: "code", value: "")]
        precondition(components.url.flatMap(LoginMethod.emailCode) == nil)
        components.queryItems = [sample, sample]
        precondition(components.url.flatMap(LoginMethod.emailCode) == nil)
        components.queryItems = [sample]
        components.host = "another-host"
        precondition(components.url.flatMap(LoginMethod.emailCode) == nil)
        components.host = callback.host
        components.scheme = "https"
        precondition(components.url.flatMap(LoginMethod.emailCode) == nil)
    }

    //= openspec/changes/animate-application-loading/specs/tracker-loading/spec.md#requirement-loading-applications
    //# The web and iOS trackers SHALL pair the waiting owl with loading text while fetching applications and remove the loader on success or failure.
    static func loading() async {
        let service = ApplicationService.shared
        let vm = DashboardViewModel()
        var fetches = 0
        service.onFetch = {
            fetches += 1
            precondition(vm.isLoading && !vm.showFirstApplication)
        }
        defer { service.onFetch = nil }
        service.fail = true
        await vm.load()
        precondition(!vm.isLoading && vm.needsRetry)
        service.fail = false
        await vm.load()
        precondition(fetches == 2 && !vm.isLoading && vm.showFirstApplication)
    }

    //= openspec/changes/improve-ios-tracker/specs/improve-ios-tracker/spec.md#requirement-tracker-actions
    //# The iOS tracker SHALL confirm deletion, support undo after rejection and distinguish empty lists from filtered results.
    static func tracker() async {
        let vm = DashboardViewModel()
        let service = ApplicationService.shared
        await vm.load()
        precondition(vm.loaded && vm.applications.isEmpty)
        let role = Application(id: 1, user_id: nil, job_title: "Engineer", status: .interview,
                               date_applied: "2026-01-05", created_at: "", updated_at: "")
        let offline = DashboardViewModel()
        service.fail = true
        await offline.load()
        precondition(offline.needsRetry)
        offline.didAdd(role)
        precondition(!offline.needsRetry && offline.filtered.first?.id == role.id)
        service.fail = false
        service.rows = [role]
        await vm.load()
        vm.statusFilter = .rejected
        vm.searchText = "Analyst"
        precondition(vm.filtered.isEmpty && !vm.applications.isEmpty)
        vm.clearFilters()
        precondition(vm.filtered.count == 1 && vm.stats.active == 1)
        service.fail = true
        await vm.reject(role)
        precondition(vm.lastRejection == nil && vm.stats.active == 1)
        service.fail = false
        await vm.reject(role)
        precondition(vm.stats.rejected == 1 && vm.lastRejection?.status == .interview)
        await vm.undo()
        precondition(vm.applications.first?.status == .interview && vm.lastRejection == nil)
        await vm.reject(role)
        service.rows[0].status = .accepted
        await vm.undo()
        precondition(service.rows.first?.status == .accepted)
        await vm.load()
        precondition(vm.stats.active == 0 && vm.stats.offers == 1 && vm.lastRejection == nil)
        service.fail = true
        await vm.deleteConfirmed(role)
        precondition(vm.applications.count == 1)
        service.fail = false
        await vm.deleteConfirmed(role)
        precondition(vm.applications.isEmpty && service.rows.isEmpty)
    }

    //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-welcome-and-first-application
    //# The iOS app SHALL greet users at sign-in and show the calm mascot only on a successfully loaded empty tracker.
    //= openspec/changes/integrate-owlffer-ios/specs/ios-mascot/spec.md#requirement-confirmed-progress
    //# The iOS tracker SHALL acknowledge a confirmed creation with a wink unless rejected or unknown, and show discovery or celebration once on a confirmed edit into interview or offer.
    static func feedback() async {
        let service = ApplicationService.shared
        let vm = DashboardViewModel()
        service.rows = []
        service.fail = true
        await vm.load()
        precondition(!vm.showFirstApplication && vm.notice == nil)
        service.fail = false
        await vm.load()
        precondition(vm.showFirstApplication)
        var role = Application(id: 10, user_id: nil, job_title: "Designer", status: .applied,
                               date_applied: "2026-01-05", created_at: "", updated_at: "")
        vm.didAdd(role)
        precondition(vm.notice?.kind == .saved && vm.notice?.shouldPlayHaptic(reduceMotion: false) == false)
        vm.dismissNotice()
        precondition(vm.notice == nil)
        vm.statusFilter = .rejected
        precondition(vm.filtered.isEmpty && !vm.showFirstApplication)
        vm.clearFilters()
        role.status = .interview
        vm.didSaveEdit(role)
        precondition(vm.notice?.kind == .interview && vm.notice?.shouldPlayHaptic(reduceMotion: false) == false)
        role.status = .offer
        vm.didSaveEdit(role)
        precondition(vm.notice?.kind == .offer)
        precondition(vm.notice?.shouldPlayHaptic(reduceMotion: false) == true)
        precondition(vm.notice?.shouldPlayHaptic(reduceMotion: true) == false)
        vm.didSaveEdit(role)
        precondition(vm.notice == nil)
        service.rows = [role]
        await vm.load()
        precondition(vm.notice == nil)
        await vm.reject(role)
        precondition(vm.notice == nil && vm.lastRejection?.status == .offer)
        await vm.undo()
        precondition(vm.notice == nil && vm.applications.first?.status == .offer)
        service.fail = true
        await vm.reject(role)
        precondition(vm.notice == nil)
        service.fail = false
        role.status = .rejected
        vm.didSaveEdit(role)
        precondition(vm.notice == nil)
        let fresh = DashboardViewModel()
        fresh.didAdd(role)
        precondition(fresh.notice == nil)
    }

    //= openspec/changes/integrate-owlffer-milestones/specs/transition-feedback/spec.md#requirement-ios-transitions
    //# The iOS tracker SHALL show acceptance once on a confirmed edit to accepted, keep encouragement inside the rejection undo bar and reserve success haptics for offers.
    static func transitions() async {
        let service = ApplicationService.shared
        let vm = DashboardViewModel()
        var role = Application(id: 11, user_id: nil, job_title: "Engineer", status: .offer,
                               date_applied: "2026-01-05", created_at: "", updated_at: "")
        service.rows = [role]
        await vm.load()
        role.status = .accepted
        vm.didSaveEdit(role)
        precondition(vm.notice?.kind == .accepted)
        precondition(vm.notice?.shouldPlayHaptic(reduceMotion: false) == false)
        vm.didSaveEdit(role)
        precondition(vm.notice == nil)
        role.status = .rejected
        vm.didSaveEdit(role)
        precondition(vm.notice == nil && vm.showEncouragement && vm.lastRejection?.status == .accepted)
        vm.didSaveEdit(role)
        precondition(!vm.showEncouragement && vm.lastRejection != nil)
        service.rows = [role]
        await vm.undo()
        precondition(vm.notice == nil && !vm.showEncouragement && vm.lastRejection == nil)
        precondition(vm.applications.first?.status == .accepted)

        let accepted = service.rows[0]
        await vm.reject(accepted)
        precondition(vm.showEncouragement && vm.notice == nil)
        await vm.load()
        precondition(!vm.showEncouragement && vm.notice == nil && vm.lastRejection != nil)
        service.fail = true
        await vm.undo()
        precondition(vm.error != nil && !vm.showEncouragement && vm.notice == nil && vm.lastRejection != nil)
        service.fail = false
        vm.dismissRejection()
        precondition(vm.lastRejection == nil && !vm.showEncouragement)
    }
}
