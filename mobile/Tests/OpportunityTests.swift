import Foundation

@main
struct OpportunityTests {
    static func main() throws {
        try savedRoles()
        try cooldowns()
        try submissions()
        print("Opportunity tests passed")
    }

    //= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-saved-roles
    //# The app and Share Extension SHALL require review of an HTTPS listing and save it to the signed-in account without applying.
    static func savedRoles() throws {
        let owner = UUID()
        func address(_ host: String, scheme: String = "https") -> String { "\(scheme)://\(host)" }
        let host = "example.org"
        for url in [address(host, scheme: "http"), address("user:pass@" + host), address(host) + "#key",
                    address(""), address("ex ample.org"), FileManager.default.temporaryDirectory.absoluteString,
                    address(host) + String(repeating: "a", count: 2000)] {
            precondition(Listing.safeLink(url) == nil)
        }
        let link = address(host) + "?id=123"
        precondition(Listing(owner: owner, link: link, company: "  ", title: "Engineer") == nil)
        precondition(Listing(owner: owner, link: link, company: "Acme", title: "") == nil)
        let listing = Listing(owner: owner, link: link, company: " Acme ", title: " Engineer ")
        let body = try JSONDecoder().decode([String: String].self, from: JSONEncoder().encode(listing))
        precondition(body == ["expected_owner": owner.uuidString, "link": link, "company": "Acme",
                              "title": "Engineer", "reviewed": ""])
        let result = try JSONDecoder().decode(ListingReceipt.self, from: Data(#"{"applicationId":123}"#.utf8))
        precondition(result.applicationId == 123 && result.message != nil)
        let wire = Data(#"{"id":"a8a0c0a2-21cd-49bb-9bcb-c3fab7899899","company_name":"Acme","job_title":"Engineer","job_url":"example","application_id":123}"#.utf8)
        let row = try JSONDecoder().decode(SavedRole.self, from: wire)
        precondition(row.companyName == "Acme" && row.jobTitle == "Engineer" && row.jobURL == "example" && row.applicationID == 123)
        precondition(ListingReceipt(savedJobId: UUID(), applicationId: nil).message != nil)
        precondition(ListingReceipt(savedJobId: nil, applicationId: nil).message == nil)
    }

    //= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-reapplication
    //# The app SHALL show employer cooldowns, keep unknown expiry blocked and allow optional local reminders for future eligibility dates.
    static func cooldowns() throws {
        let today = "2026-12-24"
        let now = Cooldown.date(today)!
        func record(_ date: String?, cleared: String? = nil) -> Cooldown {
            Cooldown(id: 10, companyName: "Example", startsOn: today, eligibleOn: date,
                     reason: "Recruiter", notes: nil, clearedAt: cleared)
        }
        precondition(record(nil).status(on: today) == .unknown)
        precondition(record(nil).reminderDate(now: now) == nil)
        precondition(record(today).status(on: today) == .elapsed)
        precondition(record(today).reminderDate(now: now) == nil)
        let future = record("2027-01-01")
        precondition(future.status(on: "2026-12-23") == .scheduled && future.status(on: today) == .blocked)
        let east = future.reminderDate(now: now, timeZone: TimeZone(secondsFromGMT: 14 * 3600)!)
        precondition(east == Cooldown.date("2027-01-01"))
        let west = future.reminderDate(now: now, timeZone: TimeZone(secondsFromGMT: -8 * 3600)!)
        precondition(west == Cooldown.date("2027-01-01")!.addingTimeInterval(17 * 3600))
        let cleared = record("2027-01-01", cleared: today)
        precondition(cleared.status(on: today) == .cleared && cleared.reminderDate(now: now) == nil)
        let firstOwner = UUID()
        let secondOwner = UUID()
        let reminder = future.reminderID(owner: firstOwner)
        precondition(reminder == cleared.reminderID(owner: firstOwner))
        precondition(reminder != future.reminderID(owner: secondOwner))
        let data = try JSONEncoder().encode(CooldownUpdate(userID: UUID(), companyName: "A", startsOn: today,
                                                          eligibleOn: nil, reason: "Test", notes: ""))
        let body = try JSONSerialization.jsonObject(with: data) as! [String: Any]
        precondition(body["eligible_on"] is NSNull && body["cleared_at"] is NSNull)
        precondition(body["company_name"] as? String == "A" && body["starts_on"] as? String == today)
        let wire = Data(#"{"id":10,"company_name":"Example","starts_on":"2026-12-24","eligible_on":"2027-01-01","reason":"Recruiter"}"#.utf8)
        let decoded = try JSONDecoder().decode(Cooldown.self, from: wire)
        precondition(decoded.companyName == future.companyName && decoded.eligibleOn == future.eligibleOn)
    }

    //= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-confirmation
    //# Application details SHALL show only the confirmed submitted resume and distinguish unavailable data from an unconfirmed submission.
    static func submissions() throws {
        let data = Data(#"[{"resume_versions":{"id":"a8a0c0a2-21cd-49bb-9bcb-c3fab7899899","name":"Backend V3"}}]"#.utf8)
        let rows = try JSONDecoder().decode([ResumeConfirmation].self, from: data)
        guard case .confirmed(let version) = ResumeConfirmation.State(rows: rows),
              case .unconfirmed = ResumeConfirmation.State(rows: []),
              case .unavailable = ResumeConfirmation.State(rows: nil) else { preconditionFailure() }
        precondition(version.name == "Backend V3")
        precondition(rows[0].event == nil)
        let receipt = Data(#"{"id":"a8a0c0a2-21cd-49bb-9bcb-c3fab7899899","file_name":"test.pdf","occurred_on":"2025-04-01","checksum":"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}"#.utf8)
        let event = try JSONDecoder().decode(ResumeConfirmation.Event.self, from: receipt)
        precondition(event.fileName == "test.pdf" && event.occurredOn == "2025-04-01")
        precondition(event.verifiedOriginal("\\x616263") == Data("abc".utf8))
        precondition(event.verifiedOriginal("\\x616264") == nil)
        precondition(event.verifiedOriginal("\\x61626G") == nil)
        let draft = Data(#"[{"draft_version_id":"a8a0c0a2-21cd-49bb-9bcb-c3fab7899899"}]"#.utf8)
        precondition((try? JSONDecoder().decode([ResumeConfirmation].self, from: draft)) == nil)
    }
}
