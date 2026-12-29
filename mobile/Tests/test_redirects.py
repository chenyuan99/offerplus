"""Check the tracked local Auth configuration without contacting a project."""
from pathlib import Path
import tomllib

#= openspec/changes/add-ios-linkedin/specs/ios-linkedin/spec.md#requirement-email-link-upgrades
## The app SHALL redeem a pending legacy or current email link once on its original redirect independently of LinkedIn availability.
config = Path(__file__).resolve().parents[2] / "supabase/config.toml"
auth = tomllib.loads(config.read_text())["auth"]
routes = auth["additional_redirect_urls"]
assert "https://127.0.0.1:3000" in routes
assert sorted(url for url in routes if url.startswith("io.offerplus:")) == [
    "io.offerplus://email-callback",
    "io.offerplus://login-callback",
]
print("Local Auth redirect tests passed")
