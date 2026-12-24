import Foundation

//= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-confirmation
//# Application details SHALL show only the confirmed submitted resume and distinguish unavailable data from an unconfirmed submission.
struct ResumeConfirmation: Decodable {
    struct Version: Decodable {
        let id: UUID
        let name: String
    }
    let version: Version

    enum CodingKeys: String, CodingKey { case version = "resume_versions" }

    enum State {
        case loading, unavailable, unconfirmed, confirmed(Version)
        init(rows: [ResumeConfirmation]?) {
            guard let rows else { self = .unavailable; return }
            if let row = rows.first { self = .confirmed(row.version) }
            else { self = .unconfirmed }
        }
    }
}

//= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-reapplication
//# The app SHALL show employer cooldowns, keep unknown expiry blocked and allow optional local reminders for future eligibility dates.
struct Cooldown: Decodable, Identifiable {
    let id: Int
    let companyName: String
    let startsOn: String
    let eligibleOn: String?
    let reason: String
    let notes: String?
    let clearedAt: String?

    enum CodingKeys: String, CodingKey {
        case id, reason, notes
        case companyName = "company_name"
        case startsOn = "starts_on"
        case eligibleOn = "eligible_on"
        case clearedAt = "cleared_at"
    }

    static var calendar: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0)!
        return cal
    }

    static func day(_ date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withFullDate]
        return formatter.string(from: date)
    }

    static func date(_ day: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withFullDate]
        return formatter.date(from: day)
    }

    enum Status { case scheduled, blocked, unknown, elapsed, cleared }
    func status(on day: String) -> Status {
        if clearedAt != nil { return .cleared }
        if startsOn > day { return .scheduled }
        guard let eligibleOn else { return .unknown }
        return eligibleOn <= day ? .elapsed : .blocked
    }

    func reminderDate(now: Date, timeZone: TimeZone = .current) -> Date? {
        guard clearedAt == nil, let eligibleOn, eligibleOn > Self.day(now),
              let midnight = Self.date(eligibleOn) else { return nil }
        var parts = Self.calendar.dateComponents([.year, .month, .day], from: midnight)
        parts.hour = 9
        parts.timeZone = timeZone
        guard let morning = Self.calendar.date(from: parts) else { return nil }
        return max(midnight, morning)
    }

    func reminderID(owner: UUID) -> String { "eligibility.\(owner.uuidString).\(id)" }

    func label(on today: String) -> String {
        switch status(on: today) {
        case .scheduled: return "Starts \(startsOn)"
        case .blocked: return "Blocked until \(eligibleOn ?? "")"
        case .unknown: return "Blocked · End date unknown"
        case .elapsed: return "Cooldown ended \(eligibleOn ?? "")"
        case .cleared: return "Cleared"
        }
    }
}

struct CooldownUpdate: Encodable {
    let userID: UUID
    let companyName: String
    let startsOn: String
    let eligibleOn: String?
    let reason: String
    let notes: String

    // The server needs explicit nulls to remove a date or reactivate a cleared record.
    enum CodingKeys: String, CodingKey {
        case userID = "user_id"
        case companyName = "company_name"
        case startsOn = "starts_on"
        case eligibleOn = "eligible_on"
        case reason, notes
        case clearedAt = "cleared_at"
    }

    func encode(to encoder: Encoder) throws {
        var values = encoder.container(keyedBy: CodingKeys.self)
        try values.encode(userID, forKey: .userID)
        try values.encode(companyName, forKey: .companyName)
        try values.encode(startsOn, forKey: .startsOn)
        try values.encode(eligibleOn, forKey: .eligibleOn)
        try values.encode(reason, forKey: .reason)
        try values.encode(notes, forKey: .notes)
        try values.encodeNil(forKey: .clearedAt)
    }
}
