import SwiftUI

struct EmployerLogo: View {
    @AppStorage("showEmployerLogos") private var showLogos = true
    let name: String
    var website: String? = nil

    var body: some View {
        let token = Bundle.main.object(forInfoDictionaryKey: "LogoDevToken") as? String
        let url = EmployerMark.logo(name: name, website: website, token: showLogos ? token : nil)
        AsyncImage(url: url) { phase in
            if let image = phase.image {
                image.resizable().scaledToFit().padding(5)
                    .frame(width: 44, height: 44).background(.white)
            } else {
                Text(EmployerMark.initials(name))
                    .font(.system(.subheadline, design: .rounded).bold())
                    .foregroundStyle(Color.accentColor)
                    .frame(width: 44, height: 44).background(Color.accentColor.opacity(0.09))
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(.primary.opacity(0.07)))
        .accessibilityHidden(true)
    }
}

struct ApplicationRow: View {
    let application: Application

    var body: some View {
        HStack(spacing: 13) {
            EmployerLogo(name: application.displayCompanyName, website: application.company_link)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline) {
                    Text(application.displayCompanyName).font(.headline).lineLimit(2)
                    Spacer(minLength: 4)
                    StatusBadge(status: application.status).fixedSize(horizontal: true, vertical: false)
                }
                Text(application.job_title).font(.subheadline).lineLimit(2)
                Text(application.formattedDate).font(.caption).foregroundStyle(.secondary)
            }
        }
        .padding(.vertical, 6)
    }
}

struct StatusBadge: View {
    let status: ApplicationStatus
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        Text(status.displayName)
            .font(.caption.weight(.semibold))
            .padding(.horizontal, 9)
            .padding(.vertical, 4)
            .foregroundStyle(status.color)
            .brightness(scheme == .dark ? 0.24 : -0.21)
            .background(status.color.opacity(0.11))
            .clipShape(Capsule())
    }
}
