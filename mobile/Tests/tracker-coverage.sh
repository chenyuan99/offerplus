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

# The standalone tests use different @main entry points. Run them separately,
# then merge overlapping Listing and Owlffer lines before writing generic XML.
xcrun llvm-cov export "$binary" -instr-profile="$tracker.profdata" -format=lcov "$package/mobile" > "$tracker.lcov"
measure() {
  local output="$RUNNER_TEMP/$1"
  shift
  swiftc -profile-generate -profile-coverage-mapping "$@" -o "$output"
  LLVM_PROFILE_FILE="$output.profraw" "$output"
  xcrun llvm-profdata merge -sparse "$output.profraw" -o "$output.profdata"
  xcrun llvm-cov export "$output" -instr-profile="$output.profdata" -format=lcov "$PWD" >> "$tracker.lcov"
}
measure owlffer Shared/OwlfferView.swift Tests/OwlfferTests.swift
measure opportunities Listing/Listing.swift OffersPlus/Models/Opportunities.swift Tests/OpportunityTests.swift
measure widgetprompt OffersPlusWidget/WidgetPrompt.swift Tests/WidgetPromptTests.swift
cd ..
python3 -I scripts/sonar/llvm.py mobile < "$tracker.lcov" > "$tracker.xml"
grep -Fq 'mobile/OffersPlus/Models/Application.swift' "$tracker.xml"
grep -Fq 'covered="true"' "$tracker.xml"
grep -Fq 'mobile/OffersPlus/Services/SupabaseService.swift' "$tracker.xml"
grep -Fq 'mobile/OffersPlus/Models/Opportunities.swift' "$tracker.xml"
grep -Fq 'mobile/OffersPlusWidget/WidgetPrompt.swift' "$tracker.xml"
