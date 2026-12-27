# Verify OfferPlus requirements

For [OpenSpec issue 2200](https://github.com/Fission-AI/OpenSpec/issues/2200), keep a stable heading and one testable sentence per requirement. Put uppercase `MUST` or `SHALL` in mandatory bodies (`MUST NOT` or `SHALL NOT` for prohibitions). Preserve RFC 2119/8174 intent. Review recommendations, permissions and ordinary words like “optional” individually.

## Run from a clean repository root

Use Python 3.11+, curl, Node 26 and Cargo. To match CI in a POSIX shell, install the tools if needed.

```sh
tools=$(mktemp -d)
npm install --prefix "$tools" --ignore-scripts --no-audit --no-fund @fission-ai/openspec@2.4.2
cargo install duvet --version '=0.4.2' --locked --root "$tools"
export PATH="$tools/node_modules/.bin:$tools/bin:$PATH"
```

```sh
openspec validate --all --strict
python3 -I scripts/traceability/check.py --generate &&
  python3 -I scripts/traceability/requirements.py &&
  duvet report --ci --require-citations --require-tests
python3 -B -m unittest discover -s scripts/traceability
```

Check each result. Inspect both implementation and test references in `.duvet/reports/report.html` and run the affected feature's behavioral tests separately. The checker extracts in fresh temporary directories. Use a clean checkout for the report too, especially after moving a spec, to avoid stale files under `.duvet/requirements/`.

The generator selects active deltas and explicitly registered accepted specs. The checker reads the generated config and checks ADDED and MODIFIED requirements and selected accepted bodies. It skips removal-only and rename-only deltas. Wording warnings alone pass. Missing mandatory wording, missed extraction and inventory differences fail (1). Invalid inputs, empty scope and tool errors also block (2). Use simple Markdown headings and paragraphs. Manually review compound quotes and each corresponding assertion.

## Review changes

After regeneration, inspect a separate candidate. Stop on checker errors or findings, which can leave partial output.

```sh
candidate=$(mktemp)
python3 -I scripts/traceability/requirements.py --print-inventory > "$candidate" &&
  diff -u .duvet/requirements.jsonl "$candidate"
```

Review every addition and loss by target path and anchor, heading, Duvet strength and whitespace-normalized quote. Explain intentional wording, strength or scope changes in the PR. On archive, select the accepted target in the feature TOML and retarget both citation roles. Edit only reviewed rows in the tracked inventory and repeat all checks. Never redirect output into the baseline or edit the generated config.

## Shared checker

[requirements.py](requirements.py) pins the [upstream script](https://github.com/chenyuan99/openspec-duvet-skill/blob/8d91799584ea847c46107ff2f5a0abec659eb6f9/skills/openspec-duvet/scripts/check_requirements.py) by commit and SHA-256. The first run needs access to raw.githubusercontent.com. Later runs verify the ignored `.duvet/checker-<commit>.py` cache before reuse. A mismatch blocks execution. Inspect and move aside a damaged cache before retrying.

To upgrade, review the upstream diff, license and tests at the proposed commit, verify the file digest from that checkout with `shasum -a 256`, then update both constants and the link here. Review the candidate diff and run the full sequence above from a clean checkout. Include the pin, workflow, scope and inventory in code review.
