import AppKit
import Foundation
import SwiftUI

@MainActor
final class AuthState: ObservableObject {
    var owner: UUID?
    var sessionOwner: UUID?
    func signOut() async throws { owner = nil }
}

// In-memory service for the standalone macOS tests. The iOS build uses Supabase.
@MainActor
final class ApplicationService {
    static let shared = ApplicationService()
    var rows: [Application] = []
    var fail = false
    var onFetch: (() -> Void)?
    var signedInOwner: UUID?

    func sessionOwner() async throws -> UUID {
        guard let signedInOwner else { throw URLError(.userAuthenticationRequired) }
        return signedInOwner
    }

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
        let calendar = Calendar(identifier: .gregorian)
        guard let day = calendar.date(from: DateComponents(year: 2026, month: 12, day: 23))
        else { preconditionFailure("Invalid test date") }
        var draft = ApplicationDraft()
        precondition(!draft.canSubmit && draft.status == .applied)
        draft.companyName = "Synthetic"
        precondition(!draft.canSubmit)
        //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-required-details
        //# The Add Application form SHALL require a nonblank company and job title.
        draft.jobTitle = " \n\t"
        precondition(!draft.canSubmit)
        draft.jobTitle = "Engineer"
        draft.companyName = "   "
        precondition(!draft.canSubmit)
        draft.companyName = "Synthetic"
        draft.notes = "Synthetic notes"
        draft.dateApplied = day
        precondition(draft.canSubmit)
        let payload = ApplicationInsert(owner: owner, draft: draft)
        let data = try JSONEncoder().encode(payload)
        let fields = try JSONDecoder().decode([String: String].self, from: data)
        precondition(fields["user_id"] == owner.uuidString, "Missing or incorrect application owner")
        precondition(fields["status"] == "applied" && fields["date_applied"] == "2026-12-23")
        precondition(fields["notes"] == "Synthetic notes")
        precondition(fields["job_title"] == "Engineer" && fields["company_name"] == "Synthetic")
        precondition(fields["job_link"] == nil && fields["company_link"] == nil)

        draft.jobLink = "https://example.org/jobs"
        draft.companyLink = "https://example.org"
        draft.notes = ""
        let linked = ApplicationInsert(owner: owner, draft: draft)
        let links = try JSONDecoder().decode([String: String].self, from: JSONEncoder().encode(linked))
        precondition(links["job_link"] == draft.jobLink && links["company_link"] == draft.companyLink)
        precondition(links["notes"] == nil)
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-account-continuity
    //# The iOS tracker SHALL submit and acknowledge a new application only for the account that opened the form.
    static func applicationSession() async throws {
        let owner = UUID()
        let other = UUID()
        let draft = ApplicationDraft(jobTitle: "Engineer", companyName: "Synthetic", notes: "Keep on retry")
        let payload = ApplicationInsert(owner: owner, draft: draft)
        var session: UUID?
        var attempts = 0
        func save(returning rowOwner: UUID?, switchTo next: UUID? = nil, fail: Bool = false) async throws -> Application {
            try await payload.submit(sessionOwner: {
                guard let session else { throw URLError(.userAuthenticationRequired) }
                return session
            }) { request in
                attempts += 1
                precondition(request.owner == owner && request.notes == "Keep on retry")
                if fail { throw URLError(.notConnectedToInternet) }
                if let next { session = next }
                return Application(id: 1, user_id: rowOwner?.uuidString.lowercased(), job_title: request.jobTitle,
                                   company_name: request.companyName,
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

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-confirmed-details
    //# The iOS tracker SHALL confirm a save only when the returned role, company, links, status, application day and notes match the submitted values.
    static func responseIntegrity() async throws {
        let owner = UUID()
        let draft = ApplicationDraft(jobTitle: "Engineer", companyName: "Synthetic",
                                     jobLink: "https://example.org/jobs", companyLink: "https://example.org",
                                     notes: "Original notes")
        let request = ApplicationInsert(owner: owner, draft: draft)
        let original = Application(id: 74, user_id: owner.uuidString.lowercased(), job_title: draft.jobTitle,
                                   company_name: draft.companyName, job_link: draft.jobLink,
                                   company_link: draft.companyLink, status: .applied,
                                   date_applied: request.dateApplied + "T00:00:00+00:00",
                                   notes: draft.notes, created_at: "", updated_at: "")
        let changes: [(inout Application) -> Void] = [
            { $0.job_title = "Phantom" }, { $0.company_name = nil }, { $0.status = .rejected },
            { $0.date_applied = "1999-01-01" }, { $0.notes = nil }, { $0.notes = "Changed" },
            { $0.job_link = nil }, { $0.company_link = "https://wrong.example.org" }
        ]
        for change in changes {
            var wrong = original
            change(&wrong)
            let result = try? await request.submit(sessionOwner: { owner }, send: { _ in wrong })
            precondition(result == nil, "Confirmed a conflicting row for the same account")
        }
        let saved = try await request.submit(sessionOwner: { owner }, send: { _ in original })
        precondition(saved.id == original.id)
        for suffix in ["", "T00:00:00Z", "T00:00:00.000Z", "T01:30:00.000000+01:30"] {
            var normalized = original
            normalized.date_applied = request.dateApplied + suffix
            _ = try await request.submit(sessionOwner: { owner }, send: { _ in normalized })
        }
        for suffix in ["T00:00:00ZNOTADATE", "T00:00:00.000Z!", "T00:00:00+00:00 ", "T00:00:00.000001Z",
                       "T00:60:00+01:00", "T01:00:00+00:60", "T00:00:00.000000001Z",
                       "T24:00:00+24:00", "T00:00:60+00:01", "T00:00:00+24:00"] {
            var invalid = original
            invalid.date_applied = request.dateApplied + suffix
            let result = try? await request.submit(sessionOwner: { owner }, send: { _ in invalid })
            precondition(result == nil, "Confirmed an invalid application timestamp: \(suffix)")
        }
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-application-date-labels
    //# The tracker SHALL display the UTC calendar day of application timestamps and preserve the literal day of date-only values on save and reload.
    static func midnightBoundaries() async {
        let service = ApplicationService.shared
        let originalRows = service.rows
        defer { service.rows = originalRows }
        let selectedDay = DateFormatter()
        selectedDay.dateStyle = .medium
        let owner = UUID()
        for (day, value, expected) in [
            (31, "2026-12-31T00:60:00+01:00", false),
            (23, "2026-12-23T01:00:00+00:60", false),
            (23, "2026-12-23T00:00:00.000000001Z", false),
            (23, "2026-12-23", true),
            (23, "2026-12-23T00:00:00.000000000Z", true),
            (23, "2026-12-22T16:00:00-08:00", true),
            (23, "2026-12-23T01:30:00.000000+01:30", true)
        ] {
            let calendar = Calendar(identifier: .gregorian)
            guard let date = calendar.date(from: DateComponents(year: 2026, month: 12, day: day))
            else { preconditionFailure("Invalid test date") }
            let draft = ApplicationDraft(jobTitle: "Midnight", companyName: "Dawn", dateApplied: date)
            let payload = ApplicationInsert(owner: owner, draft: draft)
            let result = try? await payload.submit(sessionOwner: { owner }) { request in
                Application(id: 9, user_id: owner.uuidString, job_title: request.jobTitle,
                            company_name: request.companyName, status: request.status,
                            date_applied: value, created_at: "", updated_at: "")
            }
            precondition((result != nil) == expected, "Unexpected confirmation for \(value)")
            guard let result else { continue }
            let expectedLabel = selectedDay.string(from: date)
            let tracker = DashboardViewModel()
            tracker.didAdd(result)
            precondition(tracker.filtered.first?.formattedDate == expectedLabel)
            service.rows = [result]
            let restored = DashboardViewModel()
            await restored.load()
            precondition(restored.filtered.first?.formattedDate == expectedLabel)
            precondition(restored.filtered.first?.date_applied == value, "Display must preserve the stored value")
        }
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-unconfirmed-save-recovery
    //# The tracker SHALL reload the original account on leaving an unconfirmed save and offer a read-only retry if verification fails.
    static func saveRecovery() async throws {
        let owner = UUID()
        let service = ApplicationService.shared
        service.signedInOwner = owner
        service.fail = false
        defer {
            service.rows = []
            service.signedInOwner = nil
            service.onFetch = nil
        }
        let vm = DashboardViewModel()
        let draft = ApplicationDraft(jobTitle: "Engineer", companyName: "Synthetic", notes: "Original")
        let request = ApplicationInsert(owner: owner, draft: draft)
        func row(_ id: Int) -> Application {
            Application(id: id, user_id: owner.uuidString, job_title: request.jobTitle,
                        company_name: request.companyName, status: request.status,
                        date_applied: request.dateApplied, notes: request.notes, created_at: "", updated_at: "")
        }
        service.rows = [row(1)]
        await vm.load()
        var attempts = 0
        func attempt(_ send: (ApplicationInsert) async throws -> Application) async {
            try? await vm.add(request) { payload in
                attempts += 1
                return try await payload.submit(sessionOwner: service.sessionOwner, send: send)
            }
        }

        // A previous identical application cannot prove the outcome of this request.
        await attempt { _ in row(1) }
        precondition(vm.needsVerification && !vm.canAdd)
        await vm.finishAdding()
        precondition(vm.applications.map(\.id) == [1] && vm.notice == nil && vm.canAdd)

        await attempt { _ in
            service.rows.append(row(2))
            throw URLError(.networkConnectionLost)
        }
        vm.searchText = "Hidden"
        await attempt { _ in row(3) }
        await vm.finishAdding()
        precondition(vm.filtered.map(\.id) == [1, 2] && vm.notice == nil && attempts == 2)

        await attempt { _ in
            service.rows.append(row(3))
            var conflict = row(3)
            conflict.notes = nil
            return conflict
        }
        service.fail = true
        await vm.finishAdding()
        precondition(vm.needsVerification && !vm.canAdd && vm.applications.count == 2)
        service.fail = false
        service.onFetch = { service.signedInOwner = UUID() }
        await vm.load()
        precondition(vm.needsVerification && vm.applications.count == 2)
        service.onFetch = { preconditionFailure("Read from the wrong account") }
        await vm.load()
        service.onFetch = nil
        service.signedInOwner = owner
        await vm.load()
        precondition(vm.applications.map(\.id) == [1, 2, 3] && vm.notice == nil && attempts == 3)

        //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-safe-retry
        //# The Add Application form SHALL allow a failed submission to be retried only after a preflight failure or a confirmed database rejection.
        // A message-only gateway timeout can arrive after PostgreSQL committed.
        await attempt { _ in
            service.rows.append(row(4))
            throw ApplicationSaveError(postgrestCode: nil)
        }
        await attempt { _ in preconditionFailure("Resubmitted an uncertain write") }
        precondition(vm.needsVerification && !vm.canAdd && attempts == 4)
        await vm.finishAdding()
        precondition(vm.applications.map(\.id) == [1, 2, 3, 4] && vm.notice == nil)
        precondition(ApplicationSaveError(postgrestCode: "504") == .unconfirmed)

        await attempt { _ in throw ApplicationSaveError(postgrestCode: "42501") }
        precondition(vm.canAdd && vm.notice == nil && attempts == 5)
        await attempt { _ in row(5) }
        await vm.finishAdding()
        precondition(vm.notice?.kind == .saved && vm.applications.first?.id == 5 && attempts == 6)
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-safe-retry
    //# The Add Application form SHALL allow a failed submission to be retried only after a preflight failure or a confirmed database rejection.
    static func formSubmission() async {
        let owner = UUID()
        let draft = ApplicationDraft(jobTitle: "Jasper", companyName: "Mesa", notes: "Mesa retry 394")
        let recovery = ApplicationRecovery()
        let form = ApplicationSubmission()
        precondition(!form.canSubmit(ApplicationDraft()) && form.guidance == nil)
        let uncertain = await form.save(draft, owner: owner, recovery: recovery) { request in
            precondition(form.isSaving && !form.canSubmit(draft) && request.owner == owner)
            let doubleTap = await form.save(draft, owner: owner, recovery: recovery) { _ in preconditionFailure("Duplicate insert") }
            precondition(!doubleTap)
            throw ApplicationSaveError(postgrestCode: nil)
        }
        precondition(!uncertain && !form.canSubmit(draft) && form.phase == .unconfirmed)
        precondition(form.guidance?.contains("Close to refresh") == true)
        let retry = await form.save(draft, owner: owner, recovery: recovery) { _ in preconditionFailure("Replayed a timeout") }
        precondition(!retry)

        let denied = ApplicationSubmission()
        _ = await denied.save(draft, owner: owner, recovery: recovery) { _ in preconditionFailure("Duplicate new form") }
        precondition(denied.phase == .duplicate && denied.guidance != nil)
        recovery.discard(recovery.drafts(for: owner)[0].id, owner: owner)
        let rejected = await denied.save(draft, owner: owner, recovery: recovery) { _ in
            throw ApplicationSaveError(postgrestCode: "42501")
        }
        precondition(!rejected && denied.canSubmit(draft) && denied.guidance?.contains("try again") == true)
        let saved = await denied.save(draft, owner: owner, recovery: recovery) { request in
            precondition(denied.guidance == nil && request.notes == draft.notes)
        }
        precondition(saved && denied.phase == .saved && !denied.canSubmit(draft))
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-draft-recovery
    //# The tracker SHALL retain unconfirmed drafts for the original account during the app session without allowing a repeat submission, and offer sign-in recovery after session preflight failure.
    static func draftRecovery() async {
        let recovery = ApplicationRecovery()
        let owner = UUID()
        let other = UUID()
        var draft = ApplicationDraft(jobTitle: "Engineer", companyName: "Synthetic", notes: "Only A")
        let form = ApplicationSubmission()
        _ = await form.save(draft, owner: owner, recovery: recovery) { request in
            precondition(form.isSaving && recovery.drafts(for: other).isEmpty)
            _ = try await request.submit(sessionOwner: { throw URLError(.userAuthenticationRequired) }) { _ in
                preconditionFailure("Posted with expired session")
            }
        }
        precondition(form.phase == .session && form.guidance != nil && form.canSubmit(draft))
        await form.returnToLogin(owner: owner, active: owner, session: other) {
            preconditionFailure("Signed out a different account")
        }
        await form.returnToLogin(owner: owner, active: owner, session: owner) {
            precondition(form.openingLogin && !form.canSubmit(draft))
            throw URLError(.notConnectedToInternet)
        }
        precondition(!form.openingLogin && form.signInFailed)
        form.signInFailed = false
        await form.returnToLogin(owner: owner, active: owner, session: owner) {
            precondition(form.openingLogin)
        }
        precondition(!form.signInFailed)
        draft.notes += " edited"
        form.preserveEdits(draft, owner: owner, recovery: recovery)
        let pending = recovery.drafts(for: owner)
        precondition(pending.count == 1 && pending[0].draft.notes == draft.notes && !pending[0].uncertain)
        let restored = ApplicationSubmission(restoring: pending[0])
        precondition(restored.canSubmit(draft) && pending[0].action == "Resume draft")
        _ = await restored.save(draft, owner: other, recovery: recovery) { _ in preconditionFailure("Crossed accounts") }
        restored.preserveEdits(draft, owner: owner, recovery: recovery)
        _ = await restored.save(draft, owner: owner, recovery: recovery) { _ in
            throw ApplicationSaveError(postgrestCode: "403")
        }
        let submitted = ApplicationInsert(owner: owner, draft: draft)
        draft.notes = "New notes"
        restored.preserveEdits(draft, owner: owner, recovery: recovery)
        precondition(recovery.containsUnconfirmed(submitted))
        precondition(!recovery.containsUnconfirmed(ApplicationInsert(owner: other, draft: draft)))
        let review = recovery.drafts(for: owner)
        precondition(review.count == 1 && review[0].uncertain && review[0].id == pending[0].id)
        precondition(review[0].action == "Review unconfirmed draft" && review[0].title == "Engineer at Synthetic")
        precondition(review[0].draft.notes == draft.notes)
        let locked = ApplicationSubmission(restoring: review[0])
        precondition(!locked.canSubmit(draft) && locked.guidance != nil)
        _ = await locked.save(draft, owner: owner, recovery: recovery) { _ in preconditionFailure("Duplicate") }
        recovery.discard(review[0].id, owner: other)
        precondition(recovery.drafts(for: owner).count == 1 && recovery.drafts(for: other).isEmpty)
        recovery.discard(review[0].id, owner: owner)
        precondition(recovery.drafts(for: owner).isEmpty)
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-draft-recovery
    //# The tracker SHALL retain unconfirmed drafts for the original account during the app session without allowing a repeat submission, and offer sign-in recovery after session preflight failure.
    static func notesLayout() async {
        let owner = UUID()
        let draft = ApplicationDraft(jobTitle: "Engineer", companyName: "Synthetic", notes: "First")

        func editor(in view: NSView) -> NSTextView? {
            if let text = view as? NSTextView { return text }
            for child in view.subviews {
                if let text = editor(in: child) { return text }
            }
            return nil
        }

        // Compare the same restored form with and without review guidance in a constrained viewport.
        func editorBottom(size: DynamicTypeSize, pending: ApplicationInsert?) async -> CGFloat {
            let entry = ApplicationRecovery.Entry(id: UUID(), owner: owner, draft: draft, pending: pending)
            let view = AddApplicationView(owner: owner, restoring: entry) { _ in
                preconditionFailure("Editing Notes must not submit the draft")
            }
            .environmentObject(AuthState())
            .environmentObject(ApplicationRecovery())
            .environment(\.dynamicTypeSize, size)
            let host = NSHostingView(rootView: view)
            host.frame = NSRect(x: 0, y: 0, width: 402, height: 480)
            host.layoutSubtreeIfNeeded()
            await Task.yield()
            host.layoutSubtreeIfNeeded()

            guard let notes = editor(in: host), let scroll = notes.enclosingScrollView,
                  let layout = notes.textLayoutManager else { preconditionFailure("Missing Notes editor") }
            precondition(notes.isEditable && notes.string == draft.notes)
            notes.insertText("\nViolet", replacementRange: NSRange(location: notes.string.utf16.count, length: 0))
            host.layoutSubtreeIfNeeded()
            precondition(notes.string == "First\nViolet")
            precondition(notes.selectedRange() == NSRange(location: notes.string.utf16.count, length: 0))
            layout.ensureLayout(for: layout.documentRange)
            let origin = notes.textContainerOrigin
            var lines = Set<CGFloat>()
            layout.enumerateTextSegments(in: layout.documentRange, type: .standard, options: .rangeNotRequired) {
                _, rect, _, _ in
                lines.insert(rect.minY)
                precondition(notes.visibleRect.contains(rect.offsetBy(dx: origin.x, dy: origin.y)))
                return true
            }
            precondition(lines.count == 2, "Both Notes lines must be laid out")
            return scroll.convert(scroll.bounds, to: host).maxY
        }

        let request = ApplicationInsert(owner: owner, draft: draft)
        for size in [DynamicTypeSize.large, .accessibility5] {
            let normal = await editorBottom(size: size, pending: nil)
            let review = await editorBottom(size: size, pending: request)
            precondition(review < normal, "Guidance must reserve space below Notes")
        }
    }

    static func feedbackLayout() async {
        let owner = UUID()
        let draft = ApplicationDraft(jobTitle: "Engineer", companyName: "Synthetic")
        let recovery = ApplicationRecovery()
        let form = ApplicationSubmission()
        func render(reviewing: Bool = false) {
            let view = ApplicationSaveFeedback(submission: form, reviewing: reviewing) {
                preconditionFailure("Rendering must not start sign-in")
            }
            .frame(width: 320)
            .environment(\.dynamicTypeSize, .accessibility5)
            let image = ImageRenderer(content: view).cgImage
            guard let image else { preconditionFailure("Missing save feedback") }
            precondition(image.width == 320 && image.height > 0 && image.height < 340)
        }
        _ = await form.save(draft, owner: owner, recovery: recovery) { _ in
            render()
            throw ApplicationSaveError.session
        }
        render()
        _ = await form.save(draft, owner: owner, recovery: recovery) { _ in
            throw ApplicationSaveError.rejected
        }
        render()
        _ = await form.save(draft, owner: owner, recovery: recovery) { _ in
            throw ApplicationSaveError.unconfirmed
        }
        render()
        let entry = recovery.drafts(for: owner)[0]
        let review = AddApplicationView(owner: owner, restoring: entry) { _ in preconditionFailure("Unexpected retry") }
        let foreign = AddApplicationView(owner: UUID(), restoring: entry) { _ in preconditionFailure("Foreign draft") }
        precondition(review.reviewing && !foreign.reviewing)
        render(reviewing: review.reviewing)
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-application-date-labels
    //# The tracker SHALL display the UTC calendar day of application timestamps and preserve the literal day of date-only values on save and reload.
    static func applicationDateLabels() {
        let expected = DateFormatter()
        expected.timeZone = TimeZone(secondsFromGMT: 0)
        expected.dateStyle = .medium
        let formatter = ISO8601DateFormatter()
        func label(_ value: String) -> String {
            Application(id: 1, user_id: nil, job_title: "Westward", status: .applied,
                        date_applied: value, created_at: "", updated_at: "").formattedDate
        }
        for (raw, utcDay) in [
            ("2026-12-23", "2026-12-23"),
            ("2026-12-23T00:00:00Z", "2026-12-23"),
            ("2026-12-22T16:00:00-08:00", "2026-12-23"),
            ("2026-12-22T20:30:00.000-03:30", "2026-12-23"),
            ("2026-12-23T05:45:00.000000000+05:45", "2026-12-23"),
            ("2027-01-01T01:00:00.500+02:00", "2026-12-31"),
            ("2024-02-29T23:59:59.999999-01:00", "2024-03-01")
        ] {
            guard let midnight = formatter.date(from: utcDay + "T00:00:00Z") else { preconditionFailure() }
            precondition(label(raw) == expected.string(from: midnight), "Incorrect application day for \(raw)")
        }
        precondition(label("unknown") == "unknown")
    }

    static func main() async throws {
        applicationDateLabels()
        await feedbackLayout()
        await notesLayout()
        await draftRecovery()
        await formSubmission()
        try await responseIntegrity()
        await midnightBoundaries()
        try await saveRecovery()
        try applicationPayload()
        try await applicationSession()
        snapshotIsolation()
        accountControls()
        filtersAndLogos()
        login()
        callbacks()
        try emailUpgrade()
        await accountContinuity()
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
        precondition(LoginMethod.allCases.count == 6)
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
        components.host = "email-callback"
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
        components.host = LoginMethod.emailCallback.host
        components.scheme = "https"
        precondition(components.url.flatMap(LoginMethod.emailCode) == nil)
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-email-link-upgrades
    //# The app SHALL redeem a pending legacy or current email link once on its original redirect independently of LinkedIn availability.
    static func emailUpgrade() throws {
        let suite = UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        let pending = PendingEmailLink(defaults: defaults)
        let old = URL(string: "io.offerplus://login-callback?code=old")!
        let new = URL(string: "io.offerplus://email-callback?code=new")!
        let invalid = URL(string: "io.offerplus://email-callback?code=a&code=b")!
        func expect(_ url: URL, _ value: String?) throws {
            let result = try pending.consume(url)
            precondition(result == value)
        }

        try expect(old, nil)
        defaults.set(true, forKey: "awaitingEmailSignIn")
        try expect(new, nil)
        try expect(old, "old")
        try expect(old, nil)

        defaults.set(true, forKey: "awaitingEmailSignIn")
        pending.sent()
        try expect(old, nil)
        try expect(invalid, nil)
        try expect(new, "new")
        try expect(new, nil)
        try expect(old, nil)

        pending.sent(now: Date(timeIntervalSince1970: 0))
        do {
            _ = try pending.consume(new)
            preconditionFailure("Expired link accepted")
        } catch let error as URLError {
            precondition(error.code == .timedOut)
        }
        try expect(new, nil)
        defaults.set(true, forKey: "awaitingEmailSignIn")
        pending.clear()
        try expect(old, nil)
        pending.sent()
        pending.clear()
        try expect(new, nil)
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-provider-availability
    //# The app SHALL offer LinkedIn only with both iOS rollout and LinkedIn OIDC enabled and start one sign-in at a time.
    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-pending-callback
    //# The app SHALL consume only one exact OAuth code callback for the current system session using explicit provider mapping and PKCE.
    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-sign-in-recovery
    //# The app SHALL restore accessible choices after cancellation and announce a retry after failure or timeout.
    static func callbacks() {
        let all = LoginProviders(external: ["google": true, "github": true, "linkedin_oidc": true])
        precondition(all.buttons(rollout: false) == [.google, .github])
        precondition(all.buttons(rollout: true) == [.google, .linkedin, .github])
        precondition(LoginProviders(external: ["linkedin": true]).buttons(rollout: true).isEmpty)
        precondition(LoginProviders(external: ["linkedin_oidc": false]).buttons(rollout: true).isEmpty)
        precondition(LoginMethod.linkedin.rawValue == "Continue with LinkedIn")
        precondition(LoginProviders.displayName("linkedin_oidc") == "LinkedIn")
        let base = "io.offerplus://login-callback"
        let valid = URL(string: base + "?code=sample")!
        precondition(LoginMethod.emailCode(in: valid) == nil)
        var pending = PendingLogin()
        let cancelled = pending.start()!
        precondition(pending.start() == nil && pending.finish(cancelled))
        let current = pending.start()!
        precondition(pending.consume(valid, id: cancelled) == nil)
        precondition(pending.consume(valid, id: current) == "sample")
        precondition(pending.consume(valid, id: current) == nil)
        let timeout = pending.start()!
        precondition(pending.consume(valid, id: timeout, now: .now + .seconds(181)) == nil)
        for suffix in ["", "?code=", "?error=access_denied", "?code=x&code=y", "?code=x#token",
                       "?code=x&state=y", "/?code=x", ":91?code=x", "?code=%20", "?code=x#",
                       "@elsewhere?code=x", "?code=x&error=denied", "?code=x%26code=y"] {
            let attempt = pending.start()!
            precondition(pending.consume(URL(string: base + suffix)!, id: attempt) == nil)
            precondition(pending.consume(valid, id: attempt) == nil)
        }
        for address in ["io.offerplus://email-callback", "https://login-callback", "io.offerplus://user@login-callback"] {
            let attempt = pending.start()!
            precondition(pending.consume(URL(string: address + "?code=x")!, id: attempt) == nil)
        }
    }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-account-continuity
    //# The app SHALL restore only a supported tab and tracker rows for the authenticated account ID.
    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-account-recovery
    //# The app SHALL show authenticated methods only and distinguish empty tracker sign-out guidance from failed read retry.
    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-session-isolation
    //# The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.
    static func accountContinuity() async {
        let web = UUID(), other = UUID()
        let address = "fixture@example.invalid"
        precondition(DashboardViewModel.accountLabel(owner: web, sessionOwner: web, email: address) == "Signed in as " + address)
        precondition(DashboardViewModel.accountLabel(owner: web, sessionOwner: other, email: address) == nil)
        precondition(DashboardViewModel.accountLabel(owner: web, sessionOwner: nil, email: address) == nil)
        precondition(DashboardViewModel.accountLabel(owner: web, sessionOwner: web, email: nil) == "OfferPlus account " + web.uuidString.prefix(8))
        let suite = UUID().uuidString
        let defaults = UserDefaults(suiteName: suite)!
        defer { defaults.removePersistentDomain(forName: suite) }
        TrackerTab.saved.remember(owner: web, defaults: defaults)
        precondition(TrackerTab.restore(owner: web, defaults: defaults) == .saved)
        precondition(TrackerTab.restore(owner: other, defaults: defaults) == .applications)
        TrackerTab.clear(defaults: defaults)
        precondition(TrackerTab.restore(owner: web, defaults: defaults) == .applications)
        defaults.set(Data("unsupported".utf8), forKey: "trackerDestination")
        precondition(TrackerTab.restore(owner: web, defaults: defaults) == .applications)

        let service = ApplicationService.shared
        defer { service.signedInOwner = nil; service.rows = []; service.fail = false; service.onFetch = nil }
        service.signedInOwner = web
        service.fail = false
        service.rows = [Application(id: 8417, user_id: web.uuidString, job_title: "Private fixture",
                                    status: .interview, date_applied: "2026-01-01", created_at: "", updated_at: "")]
        let returning = DashboardViewModel(account: web)
        await returning.load()
        precondition(returning.applications.map(\.id) == [8417])
        service.onFetch = { service.signedInOwner = other }
        let interrupted = DashboardViewModel(account: web)
        await interrupted.load()
        precondition(interrupted.needsRetry && interrupted.applications.isEmpty)
        service.onFetch = nil
        let fresh = DashboardViewModel(account: other)
        await fresh.load()
        precondition(fresh.needsRetry && !fresh.showFirstApplication && fresh.applications.isEmpty)
        service.rows = []
        await fresh.load()
        precondition(fresh.showFirstApplication && !fresh.needsRetry)
        service.fail = true
        await fresh.load()
        fresh.error = nil // Dismissing a failed refresh must not imply an empty account.
        precondition(!fresh.showFirstApplication && fresh.needsRetry)

        let previous = SharedSession(owner: web, accessToken: "fixture")
        let refreshed = SharedSession(owner: web, accessToken: "new fixture")
        precondition(previous != refreshed && SharedSession.authorized(refreshed, for: web) == refreshed)
        precondition(SharedSession.authorized(nil, for: web) == nil)
        precondition(SharedSession.authorized(previous, for: other) == nil)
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
