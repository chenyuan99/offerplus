import SwiftUI

struct StatsView: View {
    let stats: Stats
    @Binding var stage: TrackerStage
    @Environment(\.colorScheme) private var scheme

    @Environment(\.horizontalSizeClass) private var width
    @Environment(\.dynamicTypeSize) private var typeSize

    private var options: [TrackerStage] {
        var stages = TrackerStage.shortcuts
        if !stages.contains(stage) { stages[2] = stage }
        return stages
    }

    var body: some View {
        if typeSize.isAccessibilitySize {
            Menu {
                ForEach(options, id: \.self) { item in
                    Button("\(item.title) · \(stats.count(item))") { stage = item }
                }
            } label: {
                Label("\(stage.title) · \(stats.count(stage))", systemImage: "line.3.horizontal.decrease.circle")
            }
        } else {
            let compactColumns = typeSize > .xLarge ? 2 : 3
            let columns = width == .regular ? 6 : compactColumns
            let selectedText: Color = scheme == .dark ? .black : .white
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: columns), spacing: 0) {
                ForEach(options, id: \.self) { item in
                    let selected = item == stage
                    Button {
                        stage = selected ? .all : item
                    } label: {
                        HStack(spacing: 5) {
                            Text(item == .preparation ? "Prep" : item.title)
                            Text("\(stats.count(item))").monospacedDigit().opacity(0.85)
                        }
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1).minimumScaleFactor(0.76)
                        .frame(maxWidth: .infinity)
                        .padding(.horizontal, 6).padding(.vertical, 8)
                        .foregroundStyle(selected ? selectedText : .primary)
                        .background(selected ? Color.accentColor : Color(uiColor: .secondarySystemBackground), in: Capsule())
                        .frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("\(item.title), \(stats.count(item))")
                    .accessibilityAddTraits(selected ? .isSelected : [])
                }
            }
            .padding(.horizontal)
        }
    }
}

struct PreparationBanner: View {
    let count: Int
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                OwlfferView(mood: .curious, size: 58)
                VStack(alignment: .leading, spacing: 3) {
                    Text(greeting).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
                    Text(count == 1 ? "1 role to prepare for" : "\(count) roles to prepare for")
                        .font(.headline)
                }
                Spacer()
                Image(systemName: "arrow.up.right").font(.subheadline.bold())
                    .padding(10).background(.background.opacity(0.72), in: Circle())
            }
            .padding(.horizontal, 14).padding(.vertical, 10)
            .background(Color("OwlMint"), in: RoundedRectangle(cornerRadius: 20))
        }
        .buttonStyle(.plain)
        .accessibilityHint("Show interviews and assessments")
    }

    private var greeting: String {
        switch Calendar.current.component(.hour, from: Date()) {
        case 5..<12: return "Good morning"
        case 12..<18: return "Good afternoon"
        default: return "Good evening"
        }
    }
}
