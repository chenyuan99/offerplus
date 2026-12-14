import Foundation

@main
struct OwlfferTests {
    //= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-local-expressions
    //# Both renderers SHALL provide calm, curious, wink, discovery, hello and celebration without remote assets or accessibility announcements.
    //= openspec/changes/introduce-owlffer-motion/specs/mascot-motion/spec.md#requirement-finite-playback
    //# Owl’ffer SHALL play at most one 3.2 second pass per appearance and remain still when motion is reduced or disabled.
    static func main() {
        let start = Date(timeIntervalSince1970: 0)
        let frames = OwlfferMood.frameDates(from: start, playOnce: true, reduceMotion: false)
        precondition(frames.count == 81 && frames.first == start)
        precondition(frames.last == start.addingTimeInterval(3.2))
        precondition(OwlfferMood.frameDates(from: start, playOnce: false, reduceMotion: false).isEmpty)
        precondition(OwlfferMood.frameDates(from: start, playOnce: true, reduceMotion: true).isEmpty)
        let expected = ["calm", "curious", "wink", "discovery", "hello", "celebration"]
        precondition(Set(OwlfferMood.allCases.map(\.rawValue)).isSuperset(of: expected))
        for mood in OwlfferMood.allCases {
            precondition(mood.phase(at: 0) != mood.phase(at: 1))
            precondition(mood.phase(at: 0) == mood.phase(at: 3.2))
            precondition(mood.phase(at: 0) == mood.phase(at: 8))
        }
    }
}
