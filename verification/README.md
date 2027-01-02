# State-machine and property-test audit

Three independent reviews used [Everystate](https://github.com/mattzcarey/everystate)
after the first extraction fixes at `5fd61c6`. Each reviewer received this prompt.

> Find implicit state machines in this codebase. Map their states and transitions, and flag any invalid states, races, or lost updates.

The reviewers covered scoring and aggregation, document processing and
caches, and CLI and release behavior. They reproduced the concrete failures
before modeling the repairs. The historical controls deliberately preserve
the failing transitions.

## Reproduce

From the repository root with Node, npm, and Bash installed, run

```sh
npm ci
npm run test:models
npm test
```

The separate model command runs Everystate 0.4.14 via npm exec. It needs
a supported native binary and registry access on first use. With that
version already on PATH, use `bash verification/check.sh`. The application
has no Everystate runtime dependency. For an individual counterexample, run
`everystate -json -config verification/core/Replay.cfg verification/core/Aggregation.tla`.
That control should exit 12 with an ExactLocations violation.

## Results

All 23 checks in [the manifest](suite.json) matched their expected outcomes.
Eight default checks succeeded. Thirteen controls violated safety invariants
and two exposed liveness failures. The historical release model checks only
the limited guarantees its old implementation provided. Its stricter checks
are separate failing configurations.

| Model and scope | Transitions | Distinct states | Result and code change |
|---|---|---:|---|
| [CoreScoring](core/CoreScoring.tla), one edge of weight 1–3, first composition | Built → scored → edited → rescored → composed, including direct composition | 15 | Composing before single-term scoring or after an edge edit reused missing or stale values. A graph revision invalidates cached metrics. Composition refreshes terms as needed. |
| [Aggregation](core/Aggregation.tla), four mentions in three sentences | Observe occurrence → increment frequency → record sentence if new | 24 | Replaying sentence 0 after 0 and 1 produced 0, 1, 0. Sorted insertion keeps each ID once and preserves mention count. |
| [Rescore](core/Rescore.tla), two items in one pass | Stage score → stage next score or fail → publish or discard | 5 | A failed second callback left mixed scores. Stage results until all callbacks succeed. Reject reentrancy and graph mutation during a scoring callback. |
| [Options](pipeline/Options.tla), three documents and two languages | Snapshot → create or reuse language extractor → emit → repeat | 17 | Changing top from 1 to 2 during English, German, English formerly produced 1, 2, 1. One snapshot now yields 1, 1, 1. |
| [Similarity](pipeline/Similarity.tla), three keys, capacity two | Miss → insert, hit → refresh, overflow → evict, clear → empty | 10 | Reading A, B, A, C evicted A despite the intervening hit. LRU now keeps A and C in all four maps. |
| [Stream](pipeline/Stream.tla), four queued calls, two items | Queue → pull → yield, finish, fail or return → closed | 291 | No reordering or lost replies under the modeled assumptions. A queued return can wait forever if a source pull never settles. |
| [Release](release/Release.tla), historical path, one edit and up to two failures | Verify → tag → publish → acknowledge → push → release | 65 | The local tag blocked retries. Losing an npm reply stranded a published version. Editing the working tree could change the package after tagging. |
| [Resume](release/Resume.tla), one version, up to two failures, edit per attempt | Check tag → isolated build → inspect registry → publish or confirm → push → create or confirm release | 220 | Conflicts stop progress. Matching tags and artifacts allow explicit recovery without re-upload. The script pushes the checked tag object and never writes main. |

## Traces and other state

Five actual TypeScript traces conformed, totaling 38 observations. The
[core trace](core/trace.ts) infers the score revision from term weights.
The [pipeline traces](pipeline/trace.ts) use yielded results and observed
map order. The [release trace](release/trace.ts) runs the real planner with
simulated services, loses the successful npm reply and resumes. It never
invokes Git, npm or GitHub. Trace checks cover the observed finite runs.
The temporal properties are checked on the models.

- **Tokenizer and ranking.** A sentence boundary closes the current block.
  Complete candidates aggregate before scoring. Ranking uses ascending
  finite scores, with exact ties in insertion order. Deduplication scans in
  rank order until top is full. The former sliding-phrase tie rule could
  create a cycle. Tests cover permutations and near ties. Filters and
  rerankers still receive all applicable candidates before selection.
- **CLI.** Resolve entry point → parse → validate → choose text or file →
  extract → print or report an error. A symlink could miss dispatch entirely,
  and an empty text option could mask a valid file. Package smoke covers the
  symlink. CLI tests exercise validation, errors and successful output.
- **Demo and workflows.** Demo navigation switches synchronously between
  four panels. The tag workflow runs after a tag push. GitHub release
  creation does not wait for that independent CI result.

## Property-based testing

The main weakness was that empty outputs or two executions with the same
bug could satisfy the old assertions. The new checks use several different
sources of expected results.

- Enumerate every contiguous n-gram in generated sentences. Check first
  surface form, frequency, exact locations, and complete candidate sets.
- Generate scores for ordered pairs. Starting with the full ranked list,
  take the first remaining candidate and eliminate its near duplicates.
  Compare the winners with the extractor's scan, including ties and top limits.
- Shuffle and repeat two families of words with known similarity scores.
  Check the exact cutoff and a threshold just below it for each built-in
  measure. Use distinct Unicode characters to predict the effect of a
  substitution on trigrams and of a swap across Jaro's matching window.
- Check all 64 feature masks, vary window and phrase length, and compare
  Unicode edit distance against a separate full-matrix implementation.
- Generate document streams with alternating languages, one-shot iterables,
  reused records, unequal word frequencies and changes to the caller's
  options. Compare LRU order to the most recent distinct accesses.
- Generate recognized CLI flags and invalid values. Rejected arguments must
  never reach extraction. Inject release interruptions before and after
  publication and require exactly one successful upload.
- With the pinned Python environment, compare shrinkable generated batches
  and every ranked item in the 39-document multilingual corpus (570 positions).
  Seven new inputs also pin scores for offline checks. See
  [the score exception](../docs/algorithm-drift.md) and
  [setup instructions](../CONTRIBUTING.md).

## Limits

These are finite abstractions. Liveness assumes a progressing source,
successful cleanup, eventual service availability, and a maintainer who
retries after a bounded number of faults. The release model assumes one
maintainer, reproducible builds, consistent registry reads, an available
GitHub CLI and no conflicting remote writers during a run. It does not
simulate the real registry, GitHub or credentials. The stream model excludes
throwing cleanup and reentrant sources. Hooks can still mutate objects they
own. Metadata and strategy instances are shared by reference. No score
rollback can undo arbitrary external side effects. The models do not prove
numerical parity or correctness on arbitrary text.

## Similarity regression checks

The allocation tests in [similarity-performance.test.ts](../test/similarity-performance.test.ts)
observe array sizes during synchronous comparisons. They check the width
of the single edit row, Jaro match arrays, empty inputs and reversed cache
hits. Run `npm run benchmark:core` separately for wall-clock measurements.

The [entry point test](../test/module-load.test.ts) imports Yaket inside a
test body. Vitest runs this file first so that Stryker can record an import
failure as a failed test. A static import can fail before any tests register.
When narrowing a mutation run with `--testFiles`, include this file to check
initialization.

The [Jaro tests](../test/jaro.test.ts) run next in Stryker. Two short
comparisons exercise unequal characters and a gap between matches before
larger inputs can time out. The public Jaro helper converts both inputs to
code points before pairing. Pairing stops once every second-input position
has been claimed. The transposition scan visits each second-input slot at
most once, stops at the last expected match and throws if the array ends
first. Tests inject a missing match and check that both scans skip long
unmatched tails.

## Mutation results

### Current audit

The [2027-01-02 audit](../docs/audits/mutation-testing-2027-01-02.md)
records fresh baseline and strengthened-suite runs, with direct kills kept
separate from timeouts. It also records the integrated Stryker 10 / Vitest 5
validation separately: the new mutator version changes the denominator, so
its score must not be treated as a like-for-like test-suite improvement over
Stryker 9. Earlier runs below are historical evidence, not the current score.

### Similarity follow-up

The [run on `1a69eca`](https://github.com/adewale/yaket/actions/runs/53105746643/job/164448419400)
had 40 survivors in `similarity.ts`. Replaying those changes against the
original source with the new tests caught 13 score changes, 12 changes to
allocations, and four exceptions during module initialization.

After simplification, the full local run killed 694 of 735 mutations directly.
Stryker counted 14 timeouts for a score of 96.33%. There were 23 survivors
and four uncovered mutations overall. In `similarity.ts`, 287 were killed,
13 timed out and six survived (98.04%). None were uncovered. The six
survivors change splitting before empty words are filtered out, run a Jaro
loop for one extra iteration, or swap equal keys or equal-length inputs.

### Earlier audit

The full Stryker run on the audit build exercised 702 mutations in
`KeywordExtractor`, `SingleWord`, `ComposedWord` and `similarity`.
Tests killed 607 directly (86.47%). Another 32 timed out. Stryker counted
both for a 91.03% score, above the repository's 85% threshold. There were
58 survivors and five uncovered mutations. This run preceded the inline
location optimization, casing adjustment and final property tests.

We added direct checks for independent casing and spread, KPF and virtual
frequency, mixed invalid reranker output, exact deduplication thresholds,
short sequence similarity and replay before the first recorded sentence.
A focused rerun on the final implementation killed 84 of 87 mutations
(96.55%) with no timeouts or uncovered mutations. This is a narrower sample
than the full run. All three survivors changed comparisons against an
already stored ID. One such comparison is guarded by inequality. The other
two can perform an extra lookup that finds the existing ID, preserving
the result.

To reproduce the focused run at `c091287`, use

```sh
npm run test:mutation -- --reporters clear-text \
  --mutate 'src/ComposedWord.ts:41-65,src/ComposedWord.ts:98-98,src/ComposedWord.ts:131-133,src/KeywordExtractor.ts:168-170,src/KeywordExtractor.ts:175-177,src/SingleWord.ts:6-8,src/SingleWord.ts:103-104,src/similarity.ts:154-154,src/similarity.ts:163-163' \
  --testFiles 'test/single-word.test.ts,test/composed-word.test.ts,test/features-filter.test.ts,test/core-lifecycle.test.ts,test/keyword-extractor-hooks.test.ts,test/dedup-boundaries.test.ts,test/similarity-internals.test.ts,test/similarity-cache.test.ts'
```
