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

    var formattedDate: String {
        let isoDate = ISO8601DateFormatter()
        isoDate.formatOptions = [.withFullDate]
        guard let date = isoDate.date(from: String(date_applied.prefix(10))) else { return date_applied }
        let formatter = DateFormatter()
        formatter.timeZone = isoDate.timeZone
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

    var canSubmit: Bool {
        !jobTitle.isEmpty && !companyName.isEmpty
    }
}

//= openspec/changes/fix-ios-application-owner/specs/ios-application-creation/spec.md#requirement-owned-submission
//# The iOS tracker SHALL submit an application with the authenticated owner's UUID, status, selected date and notes.
struct ApplicationInsert: Encodable {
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
        guard try await sessionOwner() == owner else { throw URLError(.userAuthenticationRequired) }
        let row = try await send(self)
        guard row.user_id.flatMap(UUID.init(uuidString:)) == owner,
              try await sessionOwner() == owner else { throw URLError(.userAuthenticationRequired) }
        return row
    }
}

struct ApplicationUpdate: Encodable {
    var job_title: String?
    var company_name: String?
    var status: ApplicationStatus?
    var notes: String?
}
