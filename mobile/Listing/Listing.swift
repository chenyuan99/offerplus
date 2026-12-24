import Foundation

struct SavedRole: Decodable, Identifiable {
    let id: UUID
    let company_name: String
    let job_title: String
    let job_url: String
    let application_id: Int?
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
    let expected_owner: UUID
    let link: String
    let company: String
    let title: String
    let reviewed = ""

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
        self.expected_owner = owner
        self.link = url.absoluteString
        self.company = company
        self.title = title
    }
}
