import Foundation
import SwiftUI

enum ApplicationStatus: String, Codable, CaseIterable, Identifiable {
    case applied
    case in_progress
    case interview
    case rejected
    case offer
    case accepted
    case oa
    case vo
    case unknown

    var id: String { rawValue }

    // Fallback decoder so unknown DB values don't crash the app
    init(from decoder: Decoder) throws {
        let raw = try decoder.singleValueContainer().decode(String.self)
        self = ApplicationStatus(rawValue: raw) ?? .unknown
    }

    var displayName: String {
        switch self {
        case .applied:     return "Applied"
        case .in_progress: return "In Progress"
        case .interview:   return "Interview"
        case .rejected:    return "Rejected"
        case .offer:       return "Offer"
        case .accepted:    return "Accepted"
        case .oa:          return "OA"
        case .vo:          return "VO"
        case .unknown:     return "Unknown"
        }
    }

    var color: Color {
        switch self {
        case .applied:     return .blue
        case .in_progress: return .orange
        case .interview:   return .orange
        case .rejected:    return .red
        case .offer:       return .green
        case .accepted:    return .green
        case .oa:          return .purple
        case .vo:          return .indigo
        case .unknown:     return .gray
        }
    }
}

struct Application: Codable, Identifiable {
    let id: Int
    let user_id: String?
    var job_title: String
    var company_name: String?
    var job_link: String?
    var company_link: String?
    var status: ApplicationStatus
    var date_applied: String
    var notes: String?
    var is_archived: Bool?
    let created_at: String
    let updated_at: String

    var displayCompanyName: String {
        if let name = company_name, !name.isEmpty { return name }
        if let link = company_link { return CompanyNameExtractor.extract(from: link) }
        return "Unknown Company"
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-application-date-labels
    //# The tracker SHALL display the UTC calendar day of application timestamps and preserve the literal day of date-only values on save and reload.
    var formattedDate: String {
        let utc = TimeZone(secondsFromGMT: 0)
        let date: Date?
        if date_applied.count == 10 {
            let day = ISO8601DateFormatter()
            day.formatOptions = [.withFullDate]
            day.timeZone = utc
            date = day.date(from: date_applied)
        } else {
            let timestamp = Date.ISO8601FormatStyle(timeZoneSeparator: .colon,
                                                   includingFractionalSeconds: date_applied.contains("."))
            date = date_applied.wholeMatch(of: timestamp)?.output
        }
        guard let date else { return date_applied }
        let formatter = DateFormatter()
        formatter.timeZone = utc
        formatter.dateStyle = .medium
        return formatter.string(from: date)
    }
}

struct ApplicationDraft {
    var jobTitle = ""
    var companyName = ""
    var jobLink = ""
    var companyLink = ""
    var status: ApplicationStatus = .applied
    var dateApplied = Date()
    var notes = ""

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-required-details
    //# The Add Application form SHALL require a nonblank company and job title.
    var canSubmit: Bool {
        !jobTitle.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
        !companyName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
}

enum ApplicationSaveError: Error {
    case session, rejected, unconfirmed

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-safe-retry
    //# The Add Application form SHALL allow a failed submission to be retried only after a preflight failure or a confirmed database rejection.
    init(postgrestCode: String?) {
        // The SDK also decodes message-only gateway failures as PostgrestError.
        // SQLSTATE 42501 proves PostgreSQL denied the write.
        self = postgrestCode == "42501" ? .rejected : .unconfirmed
    }
}

//= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-owned-submission
//# The iOS tracker SHALL submit an application with the authenticated owner's UUID, status, selected date and notes.
struct ApplicationInsert: Encodable, Equatable {
    let owner: UUID
    let jobTitle: String
    let companyName: String
    let jobLink: String?
    let companyLink: String?
    let status: ApplicationStatus
    let dateApplied: String
    let notes: String?

    private enum CodingKeys: String, CodingKey {
        case owner = "user_id"
        case jobTitle = "job_title"
        case companyName = "company_name"
        case jobLink = "job_link"
        case companyLink = "company_link"
        case dateApplied = "date_applied"
        case status, notes
    }

    init(owner: UUID, draft: ApplicationDraft) {
        self.owner = owner
        jobTitle = draft.jobTitle
        companyName = draft.companyName
        jobLink = draft.jobLink.isEmpty ? nil : draft.jobLink
        companyLink = draft.companyLink.isEmpty ? nil : draft.companyLink
        status = draft.status
        notes = draft.notes.isEmpty ? nil : draft.notes

        let formatter = ISO8601DateFormatter()
        formatter.timeZone = .current
        formatter.formatOptions = [.withFullDate]
        dateApplied = formatter.string(from: draft.dateApplied)
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-account-continuity
    //# The iOS tracker SHALL submit and acknowledge a new application only for the account that opened the form.
    func submit(
        sessionOwner: () async throws -> UUID,
        send: (Self) async throws -> Application
    ) async throws -> Application {
        guard (try? await sessionOwner()) == owner else { throw ApplicationSaveError.session }
        let row: Application
        do {
            row = try await send(self)
        } catch ApplicationSaveError.rejected {
            throw ApplicationSaveError.rejected
        } catch {
            // A transport or decoding error may follow a committed insert.
            throw ApplicationSaveError.unconfirmed
        }
        guard (try? await sessionOwner()) == owner, matches(row) else {
            throw ApplicationSaveError.unconfirmed
        }
        return row
    }

    //= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-confirmed-details
    //# The iOS tracker SHALL confirm a save only when the returned role, company, links, status, application day and notes match the submitted values.
    private func matches(_ row: Application) -> Bool {
        guard row.user_id.flatMap(UUID.init(uuidString:)) == owner,
              row.job_title == jobTitle, row.company_name == companyName, row.status == status,
              row.job_link == jobLink, row.company_link == companyLink, row.notes == notes else { return false }

        // PostgREST represents a date-only input to timestamptz as midnight UTC.
        if row.date_applied == dateApplied { return true }
        // Foundation can normalize overflow and round subsecond precision away.
        let pattern = #"\A[0-9]{4}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](?:\.0+)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])\z"#
        let value = row.date_applied
        guard value.range(of: pattern, options: .regularExpression) != nil else { return false }
        let day = String(value.prefix(10))
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withFullDate]
        guard let localDay = formatter.date(from: day), formatter.string(from: localDay) == day,
              let midnight = formatter.date(from: dateApplied) else { return false }
        let timestamp = Date.ISO8601FormatStyle(timeZoneSeparator: .colon,
                                               includingFractionalSeconds: value.contains("."))
        return value.wholeMatch(of: timestamp)?.output == midnight
    }
}

//= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-draft-recovery
//# The tracker SHALL retain unconfirmed drafts for the original account during the app session without allowing a repeat submission, and offer sign-in recovery after session preflight failure.
@MainActor
final class ApplicationRecovery: ObservableObject {
    struct Entry: Identifiable {
        let id: UUID
        let owner: UUID
        var draft: ApplicationDraft
        let pending: ApplicationInsert?
        var uncertain: Bool { pending != nil }
        var action: String { uncertain ? "Review unconfirmed draft" : "Resume draft" }
        var title: String { "\(draft.jobTitle) at \(draft.companyName)" }
    }

    // Keep sensitive notes in memory only. Never infer a failed write from an empty read.
    @Published private var entries: [Entry] = []

    func drafts(for owner: UUID) -> [Entry] {
        entries.filter { $0.owner == owner }
    }

    func containsUnconfirmed(_ request: ApplicationInsert) -> Bool {
        entries.contains { $0.pending == request }
    }

    func discard(_ id: UUID, owner: UUID) {
        entries.removeAll { $0.id == id && $0.owner == owner }
    }

    func update(_ draft: ApplicationDraft, id: UUID, owner: UUID) {
        guard let index = entries.firstIndex(where: { $0.id == id && $0.owner == owner }) else { return }
        // Editing the notes must not change which request might already have committed.
        entries[index].draft = draft
    }

    func keep(_ draft: ApplicationDraft, id: UUID, owner: UUID, pending: ApplicationInsert?) {
        discard(id, owner: owner)
        entries.append(Entry(id: id, owner: owner, draft: draft, pending: pending))
    }
}

@MainActor
final class ApplicationSubmission: ObservableObject {
    enum Phase { case ready, saving, session, rejected, unconfirmed, saved, duplicate }
    @Published private(set) var phase: Phase = .ready

    private let id: UUID
    private let originalOwner: UUID?
    @Published private(set) var openingLogin = false
    @Published var signInFailed = false

    init(restoring entry: ApplicationRecovery.Entry? = nil) {
        originalOwner = entry?.owner
        id = entry?.id ?? UUID()
        if entry?.uncertain == true { phase = .unconfirmed }
    }

    var isSaving: Bool { phase == .saving }

    var guidance: String? {
        switch phase {
        case .unconfirmed:
            return "Couldn’t confirm. Close to refresh."
        case .duplicate:
            return "Check the unconfirmed draft first."
        case .session:
            return "Check sign-in or try again."
        case .rejected:
            return "Couldn’t save. Please try again."
        default:
            return nil
        }
    }

    func canSubmit(_ draft: ApplicationDraft) -> Bool {
        !openingLogin && draft.canSubmit && [.ready, .session, .rejected, .duplicate].contains(phase)
    }

    func preserveEdits(_ draft: ApplicationDraft, owner: UUID, recovery: ApplicationRecovery) {
        recovery.update(draft, id: id, owner: owner)
    }

    func returnToLogin(owner: UUID, active: UUID?, session: UUID?, signOut: () async throws -> Void) async {
        guard phase == .session, !openingLogin, owner == active, owner == session else { return }
        openingLogin = true
        defer { openingLogin = false }
        do {
            try await signOut()
        } catch {
            signInFailed = true
        }
    }

    func save(_ draft: ApplicationDraft, owner: UUID, recovery: ApplicationRecovery,
              using add: (ApplicationInsert) async throws -> Void) async -> Bool {
        guard canSubmit(draft), originalOwner == nil || originalOwner == owner else { return false }
        let request = ApplicationInsert(owner: owner, draft: draft)
        guard !recovery.containsUnconfirmed(request) else {
            phase = .duplicate
            return false
        }
        phase = .saving
        // Auth changes may tear down the sheet while the request is suspended.
        recovery.keep(draft, id: id, owner: owner, pending: request)
        do {
            try await add(request)
            recovery.discard(id, owner: owner)
            phase = .saved
            return true
        } catch ApplicationSaveError.session {
            recovery.keep(draft, id: id, owner: owner, pending: nil)
            phase = .session
        } catch ApplicationSaveError.rejected {
            recovery.discard(id, owner: owner)
            phase = .rejected
        } catch {
            phase = .unconfirmed
        }
        return false
    }
}

struct ApplicationUpdate: Encodable {
    var job_title: String?
    var company_name: String?
    var status: ApplicationStatus?
    var notes: String?
}
