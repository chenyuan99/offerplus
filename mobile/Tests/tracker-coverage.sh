#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
tracker="$RUNNER_TEMP/tracker"
swiftc -profile-generate -profile-coverage-mapping \
  OffersPlus/Models/Application.swift OffersPlus/Utils/CompanyNameExtractor.swift \
  OffersPlus/ViewModels/DashboardViewModel.swift OffersPlus/Views/Auth/LoginView.swift \
  OffersPlus/Views/Application/AddApplicationView.swift \
  Credentials/SharedSession.swift Shared/OwlfferView.swift Tests/TrackerTests.swift -o "$tracker"
LLVM_PROFILE_FILE="$tracker.profraw" "$tracker"
xcrun llvm-profdata merge -sparse "$tracker.profraw" -o "$tracker.profdata"

# Convert LLVM line counts to Sonar generic coverage with repository-relative paths.
xcrun llvm-cov export "$tracker" -instr-profile="$tracker.profdata" -format=lcov |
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
