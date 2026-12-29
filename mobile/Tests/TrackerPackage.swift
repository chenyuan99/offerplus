// swift-tools-version: 5.10
import PackageDescription

// The coverage runner stages this with the app's lockfile and selected source files.
let package = Package(
    name: "Tracker",
    platforms: [.macOS(.v14)],
    dependencies: [.package(url: "https://github.com/supabase/supabase-swift", from: "2.0.0")],
    targets: [
        .executableTarget(
            name: "TrackerTests",
            dependencies: [.product(name: "Supabase", package: "supabase-swift")],
            path: "mobile"
        )
    ]
)
