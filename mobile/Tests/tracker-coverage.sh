#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
python3 -I Tests/test_redirects.py
tracker="$RUNNER_TEMP/tracker"
package="$RUNNER_TEMP/tracker-package"
mkdir -p "$package"
cp Tests/TrackerPackage.swift "$package/Package.swift"
cp OffersPlus.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved "$package/"
for source in \
  OffersPlus/Models/Application.swift OffersPlus/Utils/CompanyNameExtractor.swift \
  OffersPlus/ViewModels/DashboardViewModel.swift OffersPlus/Views/Auth/LoginView.swift \
  OffersPlus/Views/Application/AddApplicationView.swift OffersPlus/Services/SupabaseService.swift \
  Listing/Listing.swift OffersPlusShare/ShareViewController.swift Tests/ShareTests.swift \
  Credentials/SharedSession.swift Shared/OwlfferView.swift Tests/TrackerTests.swift Tests/AuthTests.swift
do
  mkdir -p "$package/mobile/$(dirname "$source")"
  cp "$source" "$package/mobile/$source"
done
swift build --package-path "$package" --cache-path "$package/cache" --force-resolved-versions \
  --disable-index-store --enable-code-coverage --jobs 2
binary="$package/.build/debug/TrackerTests"
LLVM_PROFILE_FILE="$tracker.profraw" "$binary"
xcrun llvm-profdata merge -sparse "$tracker.profraw" -o "$tracker.profdata"

# Convert LLVM line counts to Sonar generic coverage with repository-relative paths.
xcrun llvm-cov export "$binary" -instr-profile="$tracker.profdata" -format=lcov "$package/mobile" |
  awk -F '[:,]' '
    BEGIN { print "<coverage version=\"1\">" }
    /^SF:/ {
      sub(/^.*\/mobile\//, "mobile/", $2)
      print "<file path=\"" $2 "\">"
    }
    /^DA:/ {
      printf "<lineToCover lineNumber=\"%d\" covered=\"%s\"/>\n", $2, ($3 > 0 ? "true" : "false")
    }
    /^end_of_record/ { print "</file>" }
    END { print "</coverage>" }
  ' > "$tracker.xml"
grep -Fq 'mobile/OffersPlus/Models/Application.swift' "$tracker.xml"
grep -Fq 'covered="true"' "$tracker.xml"
grep -Fq 'mobile/OffersPlus/Services/SupabaseService.swift' "$tracker.xml"
