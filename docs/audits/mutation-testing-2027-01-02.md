# Mutation-testing audit — 2027-01-02

## Scope and method

Audited the four existing Stryker targets: `src/SingleWord.ts`,
`src/ComposedWord.ts`, `src/KeywordExtractor.ts`, and `src/similarity.ts`.
Read the testing-best-practices skill and its mutation-testing, TypeScript,
test-type, and anti-pattern references; used real scoring objects and public
extractor hooks rather than mocks or assertions about private call counts.

The two completed runs below used **Stryker 9.6.1, Vitest 4.1.12,
Node v26.13.1, npm 11.20.0**, after the dependency refresh. Configuration
remained unchanged: four concurrent runners, `perTest` coverage, no checker,
JSON and clear-text reporters, high/low/break thresholds **90/85/85**.
No production code, mutation exclusions, runner ordering, or thresholds were
changed for this audit. These are Stryker 9 results, not evidence for the
subsequent parent-managed Stryker 10 / Vitest 5 dependency upgrade.

The pre-existing report was stale: it contained 810 mutants and obsolete
source paths/branches, versus 795 mutants for the current sources. It was
saved separately and is **not** the baseline below. The fresh baseline and
final Stryker 9 report contain identical source text in all four targets.
Other agents edited non-target files and added tests in the shared checkout;
report-level test-count changes therefore are not attributed solely to this
worker. The report's `killedBy` records do attribute every newly killed,
previously surviving/uncovered mutant below to the new mutation-contract tests.

## Score accounting

Valid denominator = `Killed + Timeout + Survived + NoCoverage`. Both completed
runs have zero errors. "Direct kills" exclude any `Killed` record whose
`statusReason` starts with `Test timed out in `; neither run contains such a
Vitest-timeout kill. Stryker's score includes its separate `Timeout` status.
Timeouts are detection signals, **not assertion-based kills**.

### Fresh baseline — before the new mutation-contract tests

`npm run test:mutation` exited **0**, completed in **2m30s**, and initially ran
415 tests. Log: `/tmp/yaket-mutation.log`.

| File | Valid | Direct kills | Stryker timeouts | Vitest timeout kills | Survived | No coverage | Killed only | Stryker score |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| All files | 795 | 751 | 7 | 0 | 32 | 5 | **94.47%** | **95.35%** |
| `ComposedWord.ts` | 176 | 163 | 0 | 0 | 12 | 1 | 92.61% | 92.61% |
| `KeywordExtractor.ts` | 214 | 199 | 0 | 0 | 12 | 3 | 92.99% | 92.99% |
| `SingleWord.ts` | 95 | 87 | 3 | 0 | 4 | 1 | 91.58% | 94.74% |
| `similarity.ts` | 310 | 302 | 4 | 0 | 4 | 0 | 97.42% | 98.71% |

### Final Stryker 9 rerun — with 11 new test cases

`npm run test:mutation` exited **0**, completed in **2m29s**, and initially ran
472 tests. Log: `/tmp/yaket-mutation-final.log`.

| File | Valid | Direct kills | Stryker timeouts | Vitest timeout kills | Survived | No coverage | Killed only | Stryker score |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| All files | 795 | 765 | 8 | 0 | 20 | 2 | **96.23%** | **97.23%** |
| `ComposedWord.ts` | 176 | 168 | 0 | 0 | 8 | 0 | 95.45% | 95.45% |
| `KeywordExtractor.ts` | 214 | 207 | 0 | 0 | 5 | 2 | 96.73% | 96.73% |
| `SingleWord.ts` | 95 | 88 | 4 | 0 | 3 | 0 | 92.63% | 96.84% |
| `similarity.ts` | 310 | 302 | 4 | 0 | 4 | 0 | 97.42% | 98.71% |

Fifteen previously surviving/uncovered mutants became direct kills: twelve
survivors and three uncovered mutants. Mutant **483** separately moved from
`Killed` to `Timeout`, so the net direct-kill increase is **14**, not 15.
Killed-only improvement: **1.76 percentage points**; Stryker improvement:
**1.88 percentage points**. Neither metric is adjusted to remove equivalents.

## Tests added and observed mutant kills

New file: `test/mutation-contracts.test.ts`. The Stryker 9 rerun measured 11
cases. Mutant IDs here belong to the saved Stryker 9 reports, not a stable
cross-version API.

| Observable contract | Newly killed IDs | Evidence |
|---|---|---|
| Empty occurrence positions use the first-sentence fallback | 473, 475 | `Survived` / `NoCoverage` → `Killed` |
| Default legacy stopword penalties remain unbounded | 0 | `Survived` → `Killed` |
| `updateH()` uses mean term frequency for a detached virtual phrase | 105 | `Survived` → `Killed` |
| Positive division by zero uses the finite legacy sentinel; zero/zero and bounded mode reject nonfinite results | 160, 167, 169 | Two survivors and one uncovered mutant → `Killed` |
| Casing-only guard handles mixed cased/uncased terms and allows a custom single-word scorer to bypass it | 236, 375, 378 | `Survived` → `Killed` |
| Custom processor/splitter preserve meaningful line boundaries | 193, 195 | `Survived` → `Killed` |
| Detailed results detach sentence IDs from candidates exposed to scoring hooks | 383 | `Survived` → `Killed` |
| Granular tokenizer override retains the supplied processor's sentence splitter | 347, 349 | `Survived` / `NoCoverage` → `Killed` |

The same file also checks an even, unsorted, distinct-sentence position median
with a repeated occurrence, and receiver binding of stateful object-form
reranking/similarity strategies. Those are contract-strengthening checks, not
claimed additional survivor kills.

After examining the final report, added a **12th case**: spread-only scoring
must not enter the casing-only divide-by-zero guard. This addresses the
remaining genuine gap behind survivor **374** (`"wspread"` → `""`). The final
Stryker 9 table above predates that case; its mutation kill is **not measured
in the Stryker 9 results**. The 12-case file passes under Vitest 5.1.2 following
the parent-managed upgrade. A subsequent mutation run is needed to verify
374's detection with that case.

This was tests-only work, not production bug-fix TDD. Initial new-test failures
were fixture setup mistakes: custom tokenization needed to trim prefiltered
text, and casing/line-boundary fixtures needed to respect YAKE's initial-token
tagging and prefilter rules. They were corrected without changing production
behavior. The baseline-to-rerun mutant status transitions provide the observed
fault-detection evidence; no production red/green cycle is claimed.

## Remaining survivor triage

All 20 final Stryker 9 survivors are accounted for below. "Equivalent" refers
to the stated scoring/extraction behavior and valid-state assumptions; it is
not a claim that every observable allocation or public object identity is
identical.

### `similarity.ts` — four output-equivalent survivors, no coverage gaps

- **548, 551**, `/\s+/` → `/\s/`: splitting a whitespace run one character
  at a time introduces empty tokens that the following `.filter(Boolean)`
  removes. The nonempty word sequence is unchanged. Adding special whitespace
  examples cannot distinguish their numeric results.
- **655**, `first > second` → `first >= second`: only equal strings change
  branch, and swapping equal strings preserves the cache key.
- **672**, shorter-input `<=` → `<`: only equal lengths change argument order;
  edit distance is symmetric. This does not reveal an uncovered distance
  result or justify private-call assertions.

No genuine uncovered similarity-output contract was found in the fresh report.
Existing similarity tests already cover Unicode, boundary filters, LRU cache
behavior, NUL-containing cache keys, and Jaro examples. No extra tests or
exclusions were added solely to force these equivalent survivors to disappear.

### `SingleWord.ts` — three recomputation-equivalent survivors

- **392**, clearing graph metrics becomes a no-op. Supported graph changes
  advance the revision, which independently invalidates cached metrics.
- **458, 461**, removing the cached graph-metric return forces recomputation
  with the same graph revision and identical numeric results.

These are not evidence of a wrong score. No private-cache inspection or
performance assertion was introduced to inflate the score.

### `ComposedWord.ts` — eight survivors

- **5**: removing the explicit empty-array condition is redundant with
  `!terms.some(...)`, which is also true for an empty array.
- **58**: `<` → `<=` follows an `id !== ids` check, so equality cannot occur.
- **73, 75**: allowing equality into the sorted-insertion branch still finds
  the existing ID and does not insert it; larger IDs were handled earlier.
- **123**: replacing `STOPWORD_WEIGHT === "bi"` with `true` is equivalent for
  the current exported constant.
- **152**: deleting the empty-term mean-frequency fallback is equivalent while
  the constructor's nonempty indexed-term invariant holds. External mutation
  of the public terms array to violate that invariant was not tested.
- **130, 133**: deleting optional chaining for neighboring terms is equivalent
  for **valid ranked candidates**, whose stopwords are interior. These remain
  **uncovered defensive endpoint-scoring cases** for direct callers of
  `computeH()` on candidates that `isValid()` rejects; not classified as
  universally equivalent or as production scoring bugs.

### `KeywordExtractor.ts` — five survivors, two uncovered mutants

- **245, 251**: removing the fast path uses the existing general hook pipeline
  with no hooks; it produces the same result records and order.
- **334, 340**: removing the no-override processor shortcut installs a wrapper
  around the same default/supplied splitter and tokenizer. Extraction outputs
  remain unchanged; processor object identity/allocation was not asserted.
- **374**: genuine spread-only feature-selection gap, addressed by the final
  12th test case but not yet rerun through Stryker 9.
- **315, 316**, `NoCoverage`: unreachable default dispatch and its error text.
  The public config parser only permits the three implemented dedup names.
  No invalid private dispatch was fabricated to cover it.

## Timeout triage and limits

Final Stryker 9 timeout IDs:

- `SingleWord.ts`: **393** (remove `addOccur` body), **400** (decrement TF),
  **445** (`3 - position`), **483** (median subtraction). These are not all
  syntactic infinite loops; treat them as timeout-only evidence. In particular,
  483 was directly killed in the baseline and timed out in the rerun, showing
  runtime sensitivity. No timeout was relabeled as an assertion kill.
- `similarity.ts`: **607, 685, 690, 716** decrement loop indices instead of
  incrementing them. The report explicitly records hit-limit termination for
  607, 685, and 716; 690 has no `statusReason`.

No narrow timeout reruns were performed. The parent requested a bounded stop
after the second Stryker 9 run, then took ownership of the dependency upgrade
and final Stryker 10 run. The outstanding endpoint-scoring and external-array-
mutation cases above remain scope limitations. The configured four-file run
is not a repository-wide mutation audit, and disabling the TypeScript checker
means runtime-killed mutants may include type-invalid mutations.

## Validation and reproducibility

Commands executed:

```sh
npm run test:mutation > /tmp/yaket-mutation.log 2>&1
npx vitest run test/mutation-contracts.test.ts
npx eslint test/mutation-contracts.test.ts
npm run typecheck
npm run test:mutation > /tmp/yaket-mutation-final.log 2>&1
npm test > /tmp/yaket-mutation-tests.log 2>&1
npm run mutation:summary
```

- Both complete mutation runs passed the unchanged break threshold of 85.
- Targeted tests: **11 passed** on Vitest 4.1.12 before the second run;
  **12 passed** on Vitest 5.1.2 after the final spread-only case.
- Targeted ESLint passed before and after the extra case.
- `npm run typecheck` passed with the 11-case file before the upgrade.
- `npm test` passed: **48 files passed, 3 skipped; 494 tests passed, 9 skipped**
  before the upgrade and extra case. Existing skips were not added or changed
  by this task. This is not a full-suite validation of the upgraded dependencies.
- No source/config/package edits, staged files, commits, or pushes by this
  worker. Other agents' unrelated checkout changes were left untouched.

Local report artifacts (temporary, not committed):

| Artifact | Meaning |
|---|---|
| `/tmp/yaket-mutation-before.json` | Stale pre-existing report; not used for score comparisons |
| `/tmp/yaket-mutation-baseline.json` | Fresh first Stryker 9 run |
| `/tmp/yaket-mutation-final9.json` | Completed second Stryker 9 run |
| `/tmp/yaket-mutation-final9-summary.log` | Separate direct-kill/timeout score summary |

SHA-256 of the fresh baseline JSON:
`4cdb434900b91eb4c3954e853698266565faf6b97f738142a7c486186193f5f6`.
SHA-256 of the final Stryker 9 JSON:
`e6b6960ad47881b42e4862d09b9ebc6c640e182f03111f490b3435dbc3a09688`.

`reports/mutation/mutation.json` is overwritten by subsequent runs. Use the
saved `final9` artifact to reproduce these tables after the parent runs
Stryker 10. Append that run's dependency versions, counts, timeout accounting,
and coverage of the 12th case separately rather than substituting its metrics
into the Stryker 9 baseline comparison.

## Integrated final validation — Stryker 10 / Vitest 5

This separate validation used **Stryker core, Vitest runner, and TypeScript
checker packages 10.3.0; Vitest 5.1.2; Node v22.24.0; npm 11.20.0**. The
checker package is installed but checking remains disabled (`checkers: []`).
The existing four targets, four runners, `perTest` coverage, reporters, and
90/85/85 thresholds were unchanged. No source, test, package, or configuration
changes were made by the final-validation worker.

Stryker 10 generated **818 mutants**, versus Stryker 9's **795**. These are
separate tool-version populations: no cross-version score improvement or
combined denominator is claimed. Within the two Stryker 10 reports, all 818
mutant definitions and all four source snapshots are identical. The only
status transitions are **522 and 523, `Survived` → `Killed`**.

### Stryker 10 accounting

The preceding Stryker 10 run (`/tmp/yaket-mutation-v10.log`) initially ran
**475 tests**, completed in **2m16s**, and passed. It already included the
12th, spread-only case, but not the 13th, four-cache clearing case.

| Stryker 10 run | Valid | Direct kills | Stryker timeouts | Vitest timeout kills | Survived | No coverage | Killed only | Stryker score |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Before four-cache case | 818 | 787 | 8 | 0 | 21 | 2 | 96.21% | 97.19% |
| Final, 13 contract cases | 818 | 789 | 8 | 0 | 19 | 2 | **96.45%** | **97.43%** |

The final full run exited **0**, initially ran **476 tests**, completed in
**2m06s**, and passed the unchanged break threshold of 85. Per-file final
counts, independently reproduced by `mutation:summary`:

| File | Valid | Direct kills | Stryker timeouts | Vitest timeout kills | Survived | No coverage | Killed only | Stryker score |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `ComposedWord.ts` | 179 | 171 | 0 | 0 | 8 | 0 | 95.53% | 95.53% |
| `KeywordExtractor.ts` | 218 | 212 | 0 | 0 | 4 | 2 | 97.25% | 97.25% |
| `SingleWord.ts` | 97 | 90 | 4 | 0 | 3 | 0 | 92.78% | 96.91% |
| `similarity.ts` | 324 | 316 | 4 | 0 | 4 | 0 | 97.53% | 98.77% |

Both Stryker 10 reports contain **zero errors** and **zero Vitest-timeout
kills**. The net increase is two assertion-based direct kills and a reduction
from 21 to 19 survivors, with unchanged timeout and no-coverage counts. Both
killed-only and Stryker scores improve by **0.24 percentage points** within
Stryker 10 (2/818). Timeouts remain detection signals, not direct kills.

### Measured final test effects and remaining population

- The spread-only case now has measured evidence: old Stryker 9 mutant **374**
  corresponds by source/replacement to Stryker 10 mutant **388**, replacing
  `"wspread"` with `""` at `KeywordExtractor.ts:322`. In the preceding Stryker
  10 report it was directly killed by test **128**; in the final report it is
  directly killed by test **458**, named “allows spread-only scoring without
  triggering the casing-only divide-by-zero guard.” Its assertion expected
  the two scored keywords and received an empty array. Thus the outstanding
  12th-case verification above is resolved, without changing the Stryker 9
  results. Test IDs are report-local and changed with runner ordering.
- The 13th case, “clears all four similarity caches and allows them to be
  repopulated,” directly kills the genuinely observable Stryker 10
  `CallExpression` mutants **522** (`cache.distance.clear()` removed,
  `similarity.ts:65`) and **523** (`cache.ratio.clear()` removed, line 66).
  Both list final test **452** in `killedBy`; both fail the public `stats()`
  assertion because one cache retains an entry after `clear()`. These are
  the only two status changes relative to the preceding Stryker 10 run.
  The test populates, clears, and repopulates all four cache types; no claim
  is made that each cache introduces a previously surviving mutant kill.
- Final Stryker 10 survivors, grouped by the same source behavior triaged
  above: `ComposedWord.ts` **5, 60, 76, 78, 128, 135, 138, 157**;
  `KeywordExtractor.ts` **255, 261, 348, 354**; `SingleWord.ts`
  **406, 475, 478**; `similarity.ts` **572, 575, 681, 698**.
  The redundant/valid-state/recomputation explanations and defensive
  endpoint-scoring limitation still apply. The spread-only and two cache
  clearing gaps are no longer survivors. The two uncovered dispatch/error
  mutants are now **327, 329** in `KeywordExtractor.ts`.
- The eight final timeout IDs are `SingleWord.ts` **407, 416, 462, 500**
  (removed occurrence body, decrement TF, `3 - position`, median subtraction)
  and `similarity.ts` **632, 712, 717, 743** (decremented loop indices).
  The report explicitly records hit-limit termination for **632, 712, 743**;
  the other five lack `statusReason`. All eight had `Timeout` status in the
  preceding Stryker 10 report too. None is counted among the 789 direct kills.

### Commands and saved evidence

Exactly one final full mutation run was performed; no additional tests,
mutation reruns, or narrow timeout reruns were added by this worker.

```sh
# Preserve the immediately preceding Stryker 10 report before overwriting it.
cp reports/mutation/mutation.json /tmp/yaket-mutation-before-final10.json
npm exec --yes --package=node@22 -- node -v
npm exec --yes --package=node@22 -- npm -v
npm ls @stryker-mutator/core @stryker-mutator/vitest-runner @stryker-mutator/typescript-checker vitest --depth=0
npm exec --yes --package=node@22 -- npm run test:mutation > /tmp/yaket-mutation-v10-final.log 2>&1
cp reports/mutation/mutation.json /tmp/yaket-mutation-final10.json
npm exec --yes --package=node@22 -- npm run mutation:summary > /tmp/yaket-mutation-final10-summary.log 2>&1
```

Report inspection also verified that final source snapshots match the checkout,
that the final mutation-contract file contains 13 cases, and that **388, 522,
523** are direct kills rather than timeout kills. Initial-run success is
mutation-run validation, not a separate full-suite/Cloudflare validation.

Local artifact SHA-256 values (temporary files, not committed):

| Artifact | SHA-256 |
|---|---|
| `/tmp/yaket-mutation-before-final10.json` | `94fa1f243724243fe303ae123a8f77efa968aa53f0b5ddf3b30e1bcf53f01544` |
| `/tmp/yaket-mutation-final10.json` | `3e7535d15a090892bd9de14a7e39b5ea28d9fd38ad2a316ae8930839b5c812cc` |
| `/tmp/yaket-mutation-v10.log` | `ff2aafd9bd6a8a42a99c3e8b7952e77689ccecd289828ec99b997037dea72889` |
| `/tmp/yaket-mutation-v10-final.log` | `dc9a264bb753db59cade4ba011e42a82a7838118d84c7950f08ac78e0d63bbe3` |

Unchanged `stryker.conf.json` SHA-256:
`17c9c05fb71f08068bbff50e400f8696cd2d3793621903298a2711999399c4a4`.
The live `reports/mutation/mutation.json` has the same hash as the saved final
Stryker 10 JSON. No files were staged by this worker; the shared checkout's
other changes were left untouched. The four-file scope, disabled checker,
remaining valid-state assumptions, and timeout-only evidence remain limits.
