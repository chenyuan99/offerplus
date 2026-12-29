import SwiftUI

struct SaveRoleView: View {
    let owner: UUID?
    let cancel: () -> Void
    let save: (Listing) async throws -> ListingReceipt
    let finished: () -> Void
    @State var link: String
    @State private var company = ""
    @State private var title = ""
    @State private var busy = false
    @State private var error: String?
    @State private var receipt: String?
    @State private var shareFailure: ShareSaveFailure?

    private var listing: Listing? {
        owner.flatMap { Listing(owner: $0, link: link, company: company, title: title) }
    }

    var body: some View {
        NavigationStack {
            Form {
                if let receipt {
                    Label(receipt, systemImage: "checkmark.circle.fill").foregroundStyle(.green)
                    Button("Done", action: finished)
                } else if let shareFailure {
                    Text(shareFailure.rawValue)
                } else if owner == nil {
                    Text("Open OfferPlus and sign in, then share the job again.")
                } else {
                    Section {
                        TextField("Job link", text: $link, axis: .vertical)
                            .keyboardType(.URL).textInputAutocapitalization(.never)
                            .autocorrectionDisabled().lineLimit(1...4)
                        TextField("Company", text: $company)
                        TextField("Job title", text: $title)
                    } header: {
                        Text("Job details")
                    } footer: {
                        Text("Use an HTTPS link without credentials or a fragment. Saving reuses matching listings and never submits an application.")
                    }
                    if let error { Text(error).foregroundStyle(.red) }
                    Button { Task { await submit() } } label: {
                        Label(busy ? "Saving…" : "Save job", systemImage: "bookmark.fill")
                            .frame(maxWidth: .infinity).padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(listing == nil)
                    .listRowBackground(Color.clear).listRowInsets(EdgeInsets())
                }
            }
            .disabled(busy)
            .interactiveDismissDisabled(busy)
            .navigationTitle("Save to OfferPlus")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    if receipt == nil { Button("Cancel", action: cancel).disabled(busy) }
                }
            }
        }
    }

    @MainActor private func submit() async {
        guard !busy, receipt == nil, shareFailure == nil, let listing else { return }
        busy = true
        defer { busy = false }
        do {
            guard let message = try await save(listing).message else { throw URLError(.badServerResponse) }
            receipt = message
        } catch let failure as ShareSaveFailure {
            shareFailure = failure
        } catch {
            self.error = "Couldn’t save. Check your connection and open OfferPlus to refresh your sign-in, then retry."
        }
    }
}
