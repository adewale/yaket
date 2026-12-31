#!/usr/bin/env bash
# Run from the repository root with everystate on PATH.
set -euo pipefail
everystate test verification/suite.json --format human
trace=$(mktemp)
trap 'rm -f "$trace"' EXIT
for spec in core/CoreScoring pipeline/Options pipeline/Similarity pipeline/Stream release/Resume; do
  node --import tsx "verification/${spec%/*}/trace.ts" "${spec#*/}" > "$trace"
  everystate conform -trace "$trace" "verification/$spec.tla"
done
