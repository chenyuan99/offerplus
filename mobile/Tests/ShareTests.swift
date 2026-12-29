import Foundation

@MainActor
enum ShareTests {
    private enum Response { case saved, existing, denied, lost, empty, conflict, serverError }

    //= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-session-isolation
    //# The app SHALL reject stale credentials and isolate widget records and share requests across sign-out and account changes.
    //= openspec/changes/upgrade-ios-tracker/specs/ios-opportunities/spec.md#requirement-saved-roles
    //# The app and Share Extension SHALL require review of an HTTPS listing and save it to the signed-in account without applying.
    static func run() async throws {
        let owner = UUID(), other = UUID(), login = UUID()
        func fixture(_ user: UUID, _ id: UUID?, expired: Bool = false) throws -> SharedSession {
            var claims: [String: Any] = ["sub": user.uuidString, "exp": expired ? 0 : Date().timeIntervalSince1970 + 600]
            claims["session_id"] = id?.uuidString
            let payload = try JSONSerialization.data(withJSONObject: claims).base64EncodedString()
                .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "+", with: "-")
                .replacingOccurrences(of: "=", with: "")
            return SharedSession(owner: user, accessToken: "fixture.\(payload).\(UUID())")
        }

        let initial = try fixture(owner, login)
        let refreshed = try fixture(owner, login)
        let replacement = try fixture(owner, UUID())
        let switched = try fixture(other, UUID())
        let invalid = SharedSession(owner: owner, accessToken: "invalid")
        let mismatched = SharedSession(owner: other, accessToken: initial.accessToken)
        let expired = try fixture(owner, login, expired: true)
        let missing = try fixture(owner, nil)
        for session in [invalid, mismatched, expired, missing] {
            precondition(ShareSave(session: session) == nil)
        }

        func check(_ name: String, before: SharedSession?, after: SharedSession?, response: Response = .saved,
                   expectedOwner: UUID? = nil, posts: Int, failure: ShareSaveFailure? = nil) async throws {
            let attempt = ShareSave(session: initial)!
            let listing = Listing(owner: expectedOwner ?? owner, link: "https://example.invalid/job",
                                  company: "Sample", title: "Engineer")!
            var current = before
            var calls = 0
            var records = [UUID: UUID]()
            let id = UUID()
            func send(_ request: URLRequest) throws -> (Data, URLResponse) {
                calls += 1
                precondition(request.httpMethod == "POST" && request.url?.path == "/rest/v1/rpc/tailor_listing")
                let body = try JSONDecoder().decode([String: String].self, from: request.httpBody!)
                precondition(body["expected_owner"] == owner.uuidString && current?.owner == owner)
                precondition(request.value(forHTTPHeaderField: "Authorization") == "Bearer " + current!.accessToken)
                current = after
                let status = response == .denied ? 403 : (response == .serverError ? 503 : 200)
                let http = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!
                if status == 200 && response != .existing { records[id] = owner }
                if response == .lost { throw URLError(.timedOut) }
                var receipt: [String: Any] = ["savedJobId": id.uuidString]
                if response == .existing { receipt = ["applicationId": 42] }
                if response == .empty { receipt = [:] }
                if response == .conflict { receipt["applicationId"] = 1 }
                return (try JSONSerialization.data(withJSONObject: receipt), http)
            }

            do {
                let receipt = try await attempt.submit(listing, current: { current }, send: send)
                precondition(failure == nil)
                if response == .existing {
                    precondition(receipt.applicationId == 42 && receipt.message == "Already in your applications")
                } else {
                    precondition(receipt.savedJobId == id && receipt.message == "Saved to OfferPlus")
                }
            } catch let actual as ShareSaveFailure {
                precondition(failure == actual)
            }
            // Even another tap after a dropped response cannot dispatch a second POST.
            if posts == 1 {
                let retry = try? await attempt.submit(listing, current: { current }, send: send)
                precondition(retry == nil)
            }
            let committed = posts == 1 && ![.existing, .denied, .serverError].contains(response)
            precondition(calls == posts && records == (committed ? [id: owner] : [:]))
            print("PASS Share", name, "POSTs", calls, "owner rows", records.count)
        }

        try await check("stable", before: initial, after: initial, posts: 1)
        try await check("pre-tap refresh", before: refreshed, after: refreshed, posts: 1)
        try await check("in-flight refresh", before: initial, after: refreshed, posts: 1)
        try await check("existing application", before: initial, after: refreshed, response: .existing, posts: 1)
        try await check("foreign listing", before: initial, after: initial, expectedOwner: other, posts: 0, failure: .session)
        for (name, session) in [("logout", nil), ("switch", switched), ("new login", replacement),
                                ("invalid", invalid), ("expired", expired), ("missing ID", missing)] {
            try await check(name + " before", before: session, after: session, posts: 0, failure: .session)
            try await check(name + " during", before: initial, after: session, posts: 1, failure: .session)
        }
        try await check("denied", before: initial, after: refreshed, response: .denied, posts: 1, failure: .denied)
        for response in [Response.lost, .empty, .conflict, .serverError] {
            try await check("\(response)", before: initial, after: refreshed, response: response,
                            posts: 1, failure: .unconfirmed)
        }
    }
}
