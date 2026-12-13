import Foundation

// In-memory service for the standalone macOS tests. The iOS build uses Supabase.
@MainActor
final class ApplicationService {
    static let shared = ApplicationService()
    var rows: [Application] = []
    var fail = false

    func fetchAll() async throws -> [Application] {
        if fail { throw URLError(.notConnectedToInternet) }
        return rows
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
    static func main() async {
        login()
        await tracker()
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
}
