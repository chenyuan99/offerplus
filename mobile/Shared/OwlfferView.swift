import SwiftUI

enum OwlfferMood: String, CaseIterable {
    case calm, curious, wink, discovery, hello, celebration
    case searching, waiting, mail, encouragement, accepted

    static let duration: TimeInterval = 3.2

    static func frameDates(from start: Date, playOnce: Bool, reduceMotion: Bool) -> [Date] {
        guard playOnce && !reduceMotion else { return [] }
        return (0...80).map { start.addingTimeInterval(Double($0) / 25) }
    }

    // Each still uses its signature pose, like the first frame of the 25 fps artwork.
    func phase(at elapsed: TimeInterval) -> Double {
        let frame: Int
        switch self {
        case .calm, .searching, .waiting, .mail, .encouragement, .accepted: frame = 0
        case .curious: frame = 34
        case .wink: frame = 27
        case .discovery, .celebration: frame = 32
        case .hello: frame = 23
        }
        let offset = Double(frame) / 25
        guard elapsed > 0 && elapsed < Self.duration else { return offset }
        return (offset + elapsed).truncatingRemainder(dividingBy: Self.duration)
    }
}

//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
//# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
//= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
//# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
//= openspec/changes/expand-owlffer-motion/specs/extended-motion/spec.md#requirement-additional-expressions
//# React and SwiftUI SHALL render searching, waiting, mail, encouragement and accepted as local decorative poses with finite playback and a reduced-motion still.
struct OwlfferView: View {
    let mood: OwlfferMood
    let size: CGFloat
    let playOnce: Bool

    init(mood: OwlfferMood, size: CGFloat, playOnce: Bool = true) {
        self.mood = mood
        self.size = size
        self.playOnce = playOnce
    }

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var start = State(initialValue: Date())

    var body: some View {
        let dates = OwlfferMood.frameDates(from: start.wrappedValue, playOnce: playOnce, reduceMotion: reduceMotion)
        Group {
            if dates.isEmpty {
                artwork(elapsed: 0)
            } else {
                TimelineView(.explicit(dates)) { tick in
                    artwork(elapsed: tick.date.timeIntervalSince(start.wrappedValue))
                }
                .task(id: mood) { start.wrappedValue = Date() }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: size * 0.21, style: .continuous))
        .accessibilityHidden(true)
    }

    private func artwork(elapsed: TimeInterval) -> some View {
        Canvas { context, bounds in
            context.scaleBy(x: bounds.width / 1000, y: bounds.height / 1000)
            let pose = OwlfferPose(mood, time: mood.phase(at: elapsed))
            pose.draw(in: context)
        }
    }
}

//= openspec/changes/animate-ios-loading/specs/ios-loading/spec.md#requirement-delayed-waiting-pose
//# The iOS tracker and sign-in form SHALL show loading text immediately, reserve one artwork slot and reveal the waiting pose only after 250 ms of uninterrupted loading.
struct OwlfferLoadingPose: View {
    let isLoading: Bool
    let idleMood: OwlfferMood?
    let size: CGFloat
    private var phase = State(initialValue: Phase.initial)

    init(isLoading: Bool, idleMood: OwlfferMood?, size: CGFloat) {
        self.isLoading = isLoading
        self.idleMood = idleMood
        self.size = size
    }

    enum Phase {
        case initial, waiting, restored

        func mood(isLoading: Bool, idleMood: OwlfferMood?) -> OwlfferMood? {
            isLoading && self == .waiting ? .waiting : idleMood
        }

        func playOnce(for mood: OwlfferMood) -> Bool {
            self == .initial || mood == .waiting
        }

        static func waitForReveal() async -> Phase? {
            do {
                try await Task.sleep(for: .milliseconds(250))
                return .waiting
            } catch {
                return nil
            }
        }
    }

    var body: some View {
        Color.clear
            .frame(width: size, height: size)
            .overlay {
                if let mood = phase.wrappedValue.mood(isLoading: isLoading, idleMood: idleMood) {
                    OwlfferView(mood: mood, size: size, playOnce: phase.wrappedValue.playOnce(for: mood))
                }
            }
            .task(id: isLoading) {
                if phase.wrappedValue == .waiting { phase.wrappedValue = .restored }
                guard isLoading, let next = await Phase.waitForReveal(), !Task.isCancelled else { return }
                phase.wrappedValue = next
            }
    }
}

// All poses share a 1000-unit canvas. The wing pivots stay on the body as the head turns.
private struct OwlfferPose {
    let mood: OwlfferMood
    let time: Double
    private var x: Double
    private var y: Double
    private var scale = 1.0
    private var tilt = 0.0
    private var lookX = 0.0
    private var lookY = 0.0
    private var openBeak = 0.0
    private var lid = 0.0
    private var wink = 0.0
    private var smile = 0.0
    private var lift = 0.0
    private var swing = 0.0
    private var stretch = 0.0
    private var breath: Double { 0.5 - 0.5 * cos(time * 2 * .pi / OwlfferMood.duration) }

    init(_ mood: OwlfferMood, time: Double) {
        self.mood = mood
        self.time = time
        switch mood {
        case .calm: (x, y) = (419, 547)
        case .curious: (x, y, scale) = (542, 540, 1.022)
        case .wink: (x, y) = (421, 546)
        case .discovery: (x, y) = (533, 521)
        case .hello: (x, y, scale) = (419, 527, 0.884)
        case .celebration: (x, y, scale) = (514, 502, 0.82)
        case .searching: (x, y, scale) = (425, 512, 0.88)
        case .waiting: (x, y, scale) = (422, 472, 0.83)
        case .mail: (x, y, scale) = (500, 441, 0.81)
        case .encouragement: (x, y, scale) = (409, 539, 0.855)
        case .accepted: (x, y, scale) = (490, 627, 0.71)
        }
        y -= 9 * breath
        switch mood {
        case .calm:
            lid = blink(1.04) + blink(2.58)
            let glance = hold(1.22, 1.55, 2.21, 2.63)
            lookX = 21 * glance
            lookY = -7 * glance
            tilt = 0.035 * hold(1.26, 1.70, 2.22, 2.80)
            y += 7 * lid
        case .curious:
            let glance = hold(0.32, 0.59, 1.65, 2.05)
            let lean = hold(0.49, 1.19, 1.78, 2.56)
            tilt = -0.026 - 0.151 * lean - 0.017 * pulse(0.85, 1.11, 1.45)
            x -= 40 * lean
            y -= 20 * lean
            lookX = -19 - 44 * glance
            lookY = -10 - 12 * glance
            lid = blink(0.37) + blink(2.12)
            openBeak = 0.45 * lean
        case .wink:
            let lean = hold(0.59, 1.07, 1.46, 2.13)
            wink = hold(0.815, 0.98, 1.46, 1.65)
            tilt = 0.025 - 0.135 * lean + 0.032 * pulse(1.7, 2, 2.33)
            y += 22 * pulse(0.45, 0.69, 0.94) - 36 * lean
            x += 20 * lean
            stretch = -0.04 * pulse(0.41, 0.69, 0.94) + 0.022 * lean
            openBeak = 0.35 * wink
            lid = blink(2.63)
        case .discovery:
            let glance = hold(0.57, 0.88, 1.68, 2.16)
            let lean = hold(0.72, 1.14, 1.91, 2.51)
            lookX = -10 - 61 * glance
            lookY = -3 - 64 * glance
            tilt = -0.02 - 0.115 * lean
            y += 22 * pulse(0.46, 0.68, 0.91) - 31 * lean - 11 * pulse(0.84, 1.04, 1.28)
            stretch = 0.024 * lean
            openBeak = 0.61 * glance
            lid = blink(0.47) + blink(2.09)
        case .hello:
            lift = hold(0.29, 0.77, 2.16, 2.73)
            swing = hold(0.62, 0.90, 2.03, 2.32) * sin(2 * .pi * (time - 0.79) / 0.59)
            tilt = -0.047 - 0.058 * lift - 0.021 * swing
            x -= 23 * lift
            y += 23 * pulse(0.17, 0.36, 0.61) - 20 * lift + 5 * swing
            lookX = 7 * lift
            lookY = -6 * lift
            lid = blink(0.34) + blink(2.45)
            openBeak = 0.24 * lift
        case .celebration:
            lift = hold(0.43, 0.95, 1.98, 2.58)
            let push = pulse(0.16, 0.43, 0.70)
            let settle = pulse(2.11, 2.44, 2.89)
            y += 51 * push - 74 * bounce - 42 * secondBounce + 23 * settle
            stretch = -0.088 * push + 0.05 * pulse(0.43, 0.69, 1.03)
            stretch -= 0.035 * pulse(1.01, 1.32, 1.58) + 0.032 * settle
            swing = bounce + 0.80 * secondBounce
            tilt = -0.036 - 0.054 * bounce + 0.055 * secondBounce
            smile = hold(0.69, 0.91, 1.87, 2.12)
            lid = blink(0.38) + smile
            openBeak = 0.76 * lift + 0.12 * secondBounce
        case .searching:
            tilt = -0.087 + scanX * 0.0009
            lookX = scanX * 0.78 - 12
            lookY = scanY * 0.33
            lid = blink(2.81)
        case .waiting:
            tilt = 0.087 - 0.06 * turn
            lookX = 39
            lookY = 52 - 32 * turn
            lid = blink(0.65) + blink(2.5)
        case .mail:
            lookX = 11 * delivery
            lookY = 32 - 54 * delivery
            tilt = -0.09 * delivery
            lid = blink(0.71) + blink(2.8)
        case .encouragement:
            let nod = pulse(0, 0.58, 1.28)
            y += 43 * nod
            tilt = -0.087 + 0.09 * nod
            lift = hold(0.48, 1.25, 2.11, 2.83)
            lid = 1
            smile = 1
        case .accepted:
            tilt = -0.07
            y += 26 * pulse(0.15, 0.5, 0.83) - 29 * toss
            lift = 1
            swing = toss
            lid = 1
            smile = 1
            openBeak = 0.65 * toss
        }
    }

    private var scanX: Double { 69 * pulse(0, 0.90, 1.47) - 40 * pulse(0.90, 1.47, 2.24) + 32 * pulse(1.47, 2.24, 3.2) }
    private var scanY: Double { 61 * pulse(0, 0.90, 1.47) - 26 * pulse(0.90, 1.47, 2.24) + 16 * pulse(1.47, 2.24, 3.2) }
    private var turn: Double { pulse(1.89, 2.31, 2.83) }
    private var delivery: Double { pulse(0.62, 1.86, 3.14) }
    private var toss: Double { pulse(0.48, 1.12, 1.89) }
    private var bounce: Double { pulse(0.43, 0.92, 1.36) }
    private var secondBounce: Double { pulse(1.32, 1.69, 2.19) }

    private func ease(_ from: Double, _ to: Double) -> Double {
        let p = min(1, max(0, (time - from) / (to - from)))
        return p * p * p * (10 + p * (-15 + 6 * p))
    }

    private func hold(_ start: Double, _ peak: Double, _ release: Double, _ end: Double) -> Double {
        ease(start, peak) - ease(release, end)
    }

    private func pulse(_ start: Double, _ peak: Double, _ end: Double) -> Double {
        hold(start, peak, peak, end)
    }

    private func blink(_ at: Double) -> Double {
        hold(at - 0.094, at, at + 0.024, at + 0.155)
    }
}

private extension Path {
    mutating func cubic(_ ax: CGFloat, _ ay: CGFloat, _ bx: CGFloat, _ by: CGFloat, _ x: CGFloat, _ y: CGFloat) {
        addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: ax, y: ay), control2: CGPoint(x: bx, y: by))
    }
}

private extension OwlfferPose {
    static let wine = Color(red: 134/255, green: 31/255, blue: 65/255)
    static let cream = Color(red: 1, green: 241/255, blue: 206/255)
    static let mint = Color(red: 169/255, green: 214/255, blue: 197/255)
    static let lavender = Color(red: 181/255, green: 186/255, blue: 228/255)

    static let grip = Color(red: 167/255, green: 53/255, blue: 84/255)
    static let honey = Color(red: 243/255, green: 170/255, blue: 54/255)
    static let navy = Color(red: 53/255, green: 39/255, blue: 68/255)
    static let gold = Color(red: 1, green: 215/255, blue: 117/255)

    var background: Color {
        switch mood {
        case .calm, .discovery, .hello, .searching, .mail: return Self.mint
        case .encouragement: return Color(red: 1, green: 214/255, blue: 190/255)
        case .accepted: return Self.gold
        default: return Self.lavender
        }
    }

    func draw(in canvas: GraphicsContext) {
        let bounds = CGRect(x: 0, y: 0, width: 1000, height: 1000)
        canvas.fill(Path(bounds), with: .color(background))
        drawSparks(canvas)
        var body = canvas
        body.translateBy(x: x, y: y)
        body.scaleBy(x: scale * (1 - 0.42 * stretch), y: scale * (1 + stretch + 0.006 * breath))
        var head = body
        head.rotate(by: .radians(tilt))
        let colors = Gradient(colors: [Color(red: 144/255, green: 38/255, blue: 70/255),
                                       Self.wine, Color(red: 126/255, green: 26/255, blue: 61/255)])
        let shading = GraphicsContext.Shading.linearGradient(colors, startPoint: .init(x: 0, y: -394),
                                                             endPoint: .init(x: 0, y: 513))
        head.fill(contour, with: shading)
        if scale < 1 {
            var torso = Path()
            torso.move(to: .init(x: -345, y: 115))
            torso.cubic(-431, 353, -462, 655, -287, 864)
            torso.addLine(to: .init(x: 312, y: 860))
            torso.cubic(449, 675, 435, 342, 338, 123)
            torso.closeSubpath()
            body.fill(torso, with: shading)
            drawWings(body)
        }
        head.translateBy(x: lookX * 0.33, y: lookY * 0.32)
        drawFace(head)
        switch mood {
        case .searching: drawLens(canvas)
        case .waiting: drawHourglass(canvas)
        case .mail: drawMail(canvas)
        case .encouragement:
            let beat = 1 + 0.15 * lift
            drawHeart(canvas, at: CGPoint(x: 815, y: 257), scale: beat, color: Self.cream)
        case .accepted: drawCap(canvas)
        default: break
        }
    }

    var contour: Path {
        let roundness = mood == .calm || mood == .wink ? 0.1 : 1.0
        let height = 332 + 17 * roundness
        let crown = -height - 13 - 13 * roundness
        let tip = 60 * roundness
        var path = Path()
        path.move(to: .init(x: -202, y: -height))
        path.cubic(-119, crown, 119, crown, 202, -height)
        path.cubic(329, -482, 450 - tip * 0.34, -333 - tip * 0.8, 376, -204)
        path.cubic(440, -121, 457, 10, 446, 161)
        path.cubic(435, 314, 402, 421, 319, 512)
        path.cubic(245, 594, -237, 599, -319, 512)
        path.cubic(-402, 421, -435, 314, -446, 161)
        path.cubic(-457, 10, -440, -121, -376, -204)
        path.cubic(-450 + tip * 0.34, -333 - tip * 0.8, -329, -482, -202, -height)
        path.closeSubpath()
        return path
    }

    func drawFace(_ head: GraphicsContext) {
        let r: Double = mood == .curious ? 241 : 234
        var mask = head
        mask.scaleBy(x: 1, y: 1 - 0.025 * wink)
        for center in [-156.0, 156.0] {
            let circle = CGRect(x: center - r, y: -r, width: r * 2, height: r * 2)
            mask.fill(Path(ellipseIn: circle), with: .color(Self.cream))
        }
        drawEye(head, side: -1, shut: lid, joy: smile)
        drawEye(head, side: 1, shut: max(lid, wink), joy: max(smile, wink))
        var beak = head
        beak.translateBy(x: lookX * 0.80, y: 48 + lookY * 0.84)
        beak.scaleBy(x: 1 + 0.085 * openBeak, y: 1 + 0.40 * openBeak)
        var path = Path()
        path.move(to: .init(x: 0, y: -22))
        path.cubic(38, -22, 47, -16, 32, 10)
        path.cubic(18, 33, 9, 42, 0, 42)
        path.cubic(-10, 42, -19, 32, -32, 10)
        path.cubic(-47, -16, -38, -22, 0, -22)
        beak.fill(path, with: .color(Self.wine))
    }

    func drawEye(_ head: GraphicsContext, side: Double, shut: Double, joy: Double) {
        var eye = head
        eye.translateBy(x: side * 157 + lookX * 0.70, y: 9 + lookY * 0.74 - (side > 0 ? wink * 4 : 0))
        if shut == 0 {
            eye.fill(Path(ellipseIn: CGRect(x: -45, y: -45, width: 90, height: 90)), with: .color(Self.wine))
            return
        }
        let span = 49 * shut
        let bend = shut * (4 + 29 * joy)
        var path = Path()
        path.move(to: .init(x: -span, y: bend * 0.42))
        path.cubic(-span * 0.51, -bend * 0.94, span * 0.51, -bend * 0.94, span, bend * 0.42)
        eye.stroke(path, with: .color(Self.wine), style: StrokeStyle(lineWidth: 90 - 58 * shut, lineCap: .round))
    }

    func drawWings(_ body: GraphicsContext) {
        if mood == .encouragement {
            wing(body, side: -1, endX: 401, endY: 473, width: 94)
            wing(body, side: 1, endX: 550, endY: 87 - 91 * lift, width: 102)
        } else if mood == .hello {
            wing(body, side: -1, endX: 410, endY: 475, width: 96)
            let endX = 421 + 144 * lift + 58 * swing + 85 * sin(lift * .pi)
            wing(body, side: 1, endX: endX, endY: 480 - 548 * lift + 29 * swing, width: 96)
        } else if mood == .celebration || mood == .accepted {
            let endX = 421 + 114 * lift + 70 * sin(lift * .pi) - 22 * swing
            for side in [-1.0, 1.0] {
                wing(body, side: side, endX: endX, endY: 475 - 443 * lift - 112 * swing, width: 111)
            }
        }
    }

    func wing(_ body: GraphicsContext, side: Double, endX: Double, endY: Double, width: Double) {
        var wing = body
        wing.translateBy(x: side * 313, y: 276)
        wing.scaleBy(x: side, y: 1)
        wing.rotate(by: .radians(atan2(endX - 313, 276 - endY)))
        wing.scaleBy(x: width / 110, y: hypot(endX - 313, 276 - endY) / 395)
        var path = Path()
        path.move(to: .init(x: -113, y: 20))
        path.cubic(-122, -114, -99, -294, -65, -352)
        path.cubic(-38, -402, 21, -411, 61, -371)
        path.cubic(116, -315, 133, -135, 112, -18)
        path.cubic(86, 109, 78, 145, 0, 150)
        path.cubic(-79, 155, -108, 100, -113, 20)
        let colors = Gradient(colors: [Color(red: 149/255, green: 40/255, blue: 73/255), Self.wine])
        wing.fill(path, with: .linearGradient(colors, startPoint: .init(x: 0, y: -400), endPoint: .init(x: 0, y: 130)))
    }

    func drawSparks(_ canvas: GraphicsContext) {
        func plus(_ x: Double, _ y: Double, _ size: Double, _ phase: Double, _ angle: Double, _ color: Color) {
            guard phase > 0.02 else { return }
            var spark = canvas
            spark.translateBy(x: x, y: y + 12 * (1 - phase))
            spark.scaleBy(x: size * phase, y: size * phase)
            spark.rotate(by: .radians(angle * (1 - phase)))
            for _ in 0..<2 {
                let bar = CGRect(x: -0.255, y: -1, width: 0.51, height: 2)
                spark.fill(Path(roundedRect: bar, cornerRadius: 0.25), with: .color(color))
                spark.rotate(by: .degrees(90))
            }
        }
        if mood == .accepted {
            plus(131, 410, 37, 0.8 + toss * 0.25, -0.68, Self.wine)
            plus(871, 355, 33, 0.8 + toss * 0.25, 0.62, Self.wine)
        } else if mood == .discovery {
            plus(83, 108, 41, hold(0.74, 1, 1.59, 1.94), -0.68, Self.wine)
            plus(175, 50, 20, hold(0.91, 1.19, 1.69, 1.97), 0.57, Self.cream)
        } else if mood == .celebration {
            plus(126, 246 - 73 * bounce, 37, hold(0.60, 0.91, 1.16, 1.56), -0.68, Self.wine)
            plus(920, 160 - 71 * secondBounce, 33, hold(1.25, 1.61, 1.91, 2.3), 0.62, Self.wine)
            plus(215, 91, 19, hold(0.77, 1.09, 1.25, 1.59), 0.56, Self.cream)
            plus(785, 90, 20, hold(1.37, 1.76, 1.95, 2.25), -0.46, Self.cream)
        }
    }
}

private extension GraphicsContext {
    func shape(_ path: Path, fill: Color, border: CGFloat) {
        self.fill(path, with: .color(fill))
        stroke(path, with: .color(OwlfferPose.navy), style: StrokeStyle(lineWidth: border, lineJoin: .round))
    }

    func line(_ path: Path, color: Color, width: CGFloat) {
        stroke(path, with: .color(color), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
    }
}

private extension Path {
    init(points: [(Double, Double)]) {
        self.init()
        addLines(points.map { CGPoint(x: $0.0, y: $0.1) })
    }
}

private extension OwlfferPose {
    func drawLens(_ canvas: GraphicsContext) {
        var lens = canvas
        lens.translateBy(x: 606 + scanX, y: 507 + scanY)
        lens.rotate(by: .degrees(0.09 * scanX))
        lens.line(Path(points: [(94, 94), (278, 278)]), color: Self.navy, width: 66)
        let glass = Path(ellipseIn: CGRect(x: -138, y: -138, width: 276, height: 276))
        lens.shape(glass, fill: Color.cyan.opacity(0.13), border: 30)
        var shine = Path()
        shine.move(to: .init(x: -52, y: -77))
        shine.cubic(-36, -89, -16, -95, 10, -92)
        lens.line(shine, color: .white, width: 22)
        lens.translateBy(x: 180, y: 211)
        lens.rotate(by: .degrees(-35))
        lens.fill(Path(ellipseIn: CGRect(x: -88, y: -57, width: 176, height: 114)), with: .color(Self.grip))
    }

    func drawHourglass(_ canvas: GraphicsContext) {
        var glass = canvas
        glass.translateBy(x: 742, y: 741)
        glass.rotate(by: .radians(.pi * ease(2.02, 2.66)))
        var outline = Path(points: [(-96, -122), (96, -122)])
        outline.cubic(96, -72, 74, -35, 29, 0)
        outline.cubic(74, 35, 96, 72, 96, 122)
        outline.addLine(to: CGPoint(x: -96, y: 122))
        outline.cubic(-96, 72, -74, 35, -29, 0)
        outline.cubic(-74, -35, -96, -72, -96, -122)
        glass.shape(outline, fill: Self.cream, border: 23)
        var sand = glass
        sand.rotate(by: .radians(-.pi * ease(2.02, 2.66)))
        sand.opacity = 1 - hold(1.97, 2.04, 2.64, 2.71)
        var top = sand
        let level = 1 - 0.8 * hold(0, 1.98, 2.21, 2.53)
        top.scaleBy(x: level, y: level)
        var grains = Path(points: [(-64, -86), (64, -86)])
        grains.cubic(56, -60, 34, -35, 0, -9)
        grains.cubic(-34, -35, -56, -60, -64, -86)
        top.fill(grains, with: .color(Self.honey))
        let peak = -4 + 61 * level
        var pile = Path()
        pile.move(to: CGPoint(x: -78, y: 107))
        pile.cubic(-45, peak, 45, peak, 78, 107)
        sand.fill(pile, with: .color(Self.honey))
        let drop = 53 * (time / 0.4).truncatingRemainder(dividingBy: 1)
        sand.line(Path(points: [(0, drop - 14), (0, drop + 4)]), color: Self.honey, width: 16)
        for edge in [-131.0, 131.0] {
            glass.line(Path(points: [(-106, edge), (106, edge)]), color: Self.navy, width: 38)
        }
    }

    func drawMail(_ canvas: GraphicsContext) {
        // Lead with the horizontal motion so the envelope clears the face before rising.
        let drift = delivery
        let across = 1 - pow(1 - drift, 3)
        var mail = canvas
        mail.translateBy(x: 500 + 309 * across, y: 747 - 460 * drift * drift)
        mail.rotate(by: .degrees(-19 * drift))
        let size = 1 - 0.46 * across
        mail.scaleBy(x: size, y: size)
        let rect = CGRect(x: -216, y: -132, width: 432, height: 264)
        mail.shape(Path(roundedRect: rect, cornerRadius: 32), fill: Self.cream, border: 21)
        mail.line(Path(points: [(-202, -109), (0, 28), (202, -109)]), color: Self.navy, width: 19)
        for side in [-1.0, 1.0] {
            mail.line(Path(points: [(205 * side, 120), (52 * side, -8)]), color: Self.navy, width: 20)
            let tip = 500 + (237 + 74 * across) * side
            let grip = CGRect(x: tip - 96, y: 698 - 28 * across, width: 192, height: 146)
            canvas.fill(Path(ellipseIn: grip), with: .color(Self.grip))
        }
        mail.fill(Path(ellipseIn: CGRect(x: -67, y: -67, width: 134, height: 134)), with: .color(Self.cream))
        drawHeart(mail, at: .zero, scale: 0.58, color: Self.wine)
    }

    func drawHeart(_ canvas: GraphicsContext, at center: CGPoint, scale: Double, color: Color) {
        var heart = canvas
        heart.translateBy(x: center.x, y: center.y)
        heart.scaleBy(x: scale, y: scale)
        var path = Path()
        path.move(to: .init(x: 0, y: 86))
        path.cubic(-196, -44, -55, -145, 0, -59)
        path.cubic(55, -145, 196, -44, 0, 86)
        heart.fill(path, with: .color(color))
    }

    func drawCap(_ canvas: GraphicsContext) {
        var cap = canvas
        let settle = pulse(1.89, 2.08, 2.53)
        cap.translateBy(x: 470 + 28 * toss, y: 296 - 143 * toss + 16 * settle)
        cap.rotate(by: .degrees(-4 + 12 * toss - 3 * settle))
        var base = Path(points: [(-156, -10), (-156, 94)])
        base.cubic(-52, 59, 52, 59, 156, 94)
        base.addLine(to: CGPoint(x: 156, y: -10))
        cap.fill(base, with: .color(Color(red: 82/255, green: 64/255, blue: 103/255)))
        let board = Path(points: [(-265, -12), (0, -93), (265, -12), (0, 65), (-265, -12)])
        cap.shape(board, fill: Self.navy, border: 26)
        let endX = 202 + 38 * pulse(0.9, 1.34, 1.9) - 26 * settle
        cap.line(Path(points: [(202, 15), (endX, 122)]), color: Self.navy, width: 17)
        cap.line(Path(points: [(0, -15), (202, 15)]), color: Self.gold, width: 14)
        cap.translateBy(x: endX, y: 15)
        let tassel = Path(points: [(-14, 99), (0, 92), (14, 99), (26, 163), (-26, 163), (-14, 99)])
        cap.shape(tassel, fill: Self.honey, border: 13)
    }
}
