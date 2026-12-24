import Foundation

//= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-confirmation
//# Application details SHALL show only the confirmed submitted resume and distinguish unavailable data from an unconfirmed submission.
struct ResumeConfirmation: Decodable {
    struct Version: Decodable {
        let id: UUID
        let name: String
    }
    let resume_versions: Version

    enum State {
        case loading, unavailable, unconfirmed, confirmed(Version)
        init(rows: [ResumeConfirmation]?) {
            guard let rows else { self = .unavailable; return }
            if let row = rows.first { self = .confirmed(row.resume_versions) }
            else { self = .unconfirmed }
        }
    }
}

//= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-reapplication
//# The app SHALL show employer cooldowns, keep unknown expiry blocked and allow optional local reminders for future eligibility dates.
struct Cooldown: Decodable, Identifiable {
    let id: Int
    let company_name: String
    let starts_on: String
    let eligible_on: String?
    let reason: String
    let notes: String?
    let cleared_at: String?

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
        if cleared_at != nil { return .cleared }
        if starts_on > day { return .scheduled }
        guard let eligible_on else { return .unknown }
        return eligible_on <= day ? .elapsed : .blocked
    }

    func reminderDate(now: Date, timeZone: TimeZone = .current) -> Date? {
        guard cleared_at == nil, let eligible_on, eligible_on > Self.day(now),
              let midnight = Self.date(eligible_on) else { return nil }
        var parts = Self.calendar.dateComponents([.year, .month, .day], from: midnight)
        parts.hour = 9
        parts.timeZone = timeZone
        guard let morning = Self.calendar.date(from: parts) else { return nil }
        return max(midnight, morning)
    }

    func reminderID(owner: UUID) -> String { "eligibility.\(owner.uuidString).\(id)" }

    func label(on today: String) -> String {
        switch status(on: today) {
        case .scheduled: return "Starts \(starts_on)"
        case .blocked: return "Blocked until \(eligible_on ?? "")"
        case .unknown: return "Blocked · End date unknown"
        case .elapsed: return "Cooldown ended \(eligible_on ?? "")"
        case .cleared: return "Cleared"
        }
    }
}

struct CooldownUpdate: Encodable {
    let user_id: UUID
    let company_name: String
    let starts_on: String
    let eligible_on: String?
    let reason: String
    let notes: String

    // The server needs explicit nulls to remove a date or reactivate a cleared record.
    enum CodingKeys: String, CodingKey { case user_id, company_name, starts_on, eligible_on, reason, notes, cleared_at }
    func encode(to encoder: Encoder) throws {
        var values = encoder.container(keyedBy: CodingKeys.self)
        try values.encode(user_id, forKey: .user_id)
        try values.encode(company_name, forKey: .company_name)
        try values.encode(starts_on, forKey: .starts_on)
        try values.encode(eligible_on, forKey: .eligible_on)
        try values.encode(reason, forKey: .reason)
        try values.encode(notes, forKey: .notes)
        try values.encodeNil(forKey: .cleared_at)
    }
}
