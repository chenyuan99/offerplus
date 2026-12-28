#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
tracker="$RUNNER_TEMP/tracker"
swiftc -profile-generate -profile-coverage-mapping \
  OffersPlus/Models/Application.swift OffersPlus/Utils/CompanyNameExtractor.swift \
  OffersPlus/ViewModels/DashboardViewModel.swift OffersPlus/Views/Auth/LoginView.swift \
  Credentials/SharedSession.swift Shared/OwlfferView.swift Tests/TrackerTests.swift -o "$tracker"
LLVM_PROFILE_FILE="$tracker.profraw" "$tracker"
xcrun llvm-profdata merge -sparse "$tracker.profraw" -o "$tracker.profdata"

# The Linux scanner checks out the same commit at a different absolute path.
xcrun llvm-cov show "$tracker" -instr-profile="$tracker.profdata" |
  sed 's|^/.*/mobile/|mobile/|' > "$tracker.coverage"
grep -Fxq 'mobile/OffersPlus/Models/Application.swift:' "$tracker.coverage"
