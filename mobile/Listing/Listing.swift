import Foundation

struct SavedRole: Decodable, Identifiable {
    let id: UUID
    let companyName: String
    let jobTitle: String
    let jobURL: String
    let applicationID: Int?

    enum CodingKeys: String, CodingKey {
        case id
        case companyName = "company_name"
        case jobTitle = "job_title"
        case jobURL = "job_url"
        case applicationID = "application_id"
    }
}

struct ListingReceipt: Decodable {
    let savedJobId: UUID?
    let applicationId: Int?

    var message: String? {
        if applicationId != nil { return "Already in your applications" }
        return savedJobId == nil ? nil : "Saved to OfferPlus"
    }
}

//= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-saved-roles
//# The app and Share Extension SHALL require review of an HTTPS listing and save it to the signed-in account without applying.
struct Listing: Encodable {
    let expectedOwner: UUID
    let link: String
    let company: String
    let title: String
    let reviewed = ""

    enum CodingKeys: String, CodingKey {
        case expectedOwner = "expected_owner"
        case link, company, title, reviewed
    }

    static func safeLink(_ text: String) -> URL? {
        let input = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard input.hasPrefix("https://"), !input.contains("\\"), !input.contains(where: \.isWhitespace),
              let url = URL(string: input), let host = url.host, !host.isEmpty,
              url.user == nil, url.password == nil, url.fragment == nil,
              url.absoluteString.count <= 2000 else { return nil }
        return url
    }

    init?(owner: UUID, link: String, company: String, title: String) {
        let company = company.trimmingCharacters(in: .whitespacesAndNewlines)
        let title = title.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = Self.safeLink(link), (1...300).contains(company.unicodeScalars.count),
              (1...300).contains(title.unicodeScalars.count) else { return nil }
        self.expectedOwner = owner
        self.link = url.absoluteString
        self.company = company
        self.title = title
    }
}

enum ShareSaveFailure: String, Error {
    case session = "Your sign-in changed. Open OfferPlus and check Saved Jobs and Applications in the original account."
    case denied = "OfferPlus couldn’t save this job. Open the app and check your sign-in."
    case unconfirmed = "We couldn’t confirm the save. Check Saved Jobs and Applications before sharing again."
}
