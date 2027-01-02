# Changelog

All notable changes to this project will be documented in this file.

## Unreleased

### Changed

- Use the TypeScript 7.1.2 native compiler for builds and typechecking through
  an explicit npm alias. Retain TypeScript 5 for ESLint's classic Compiler API;
  keep all strictness and declaration checks enabled.
- Upgrade fast-check to 5.0.1, use namespace imports, and await every property
  assertion (including synchronous properties). Enforce handled promises in
  tests with type-aware linting; preserve generators, assertions and run counts.
- Upgrade development Node typings to 26.6.12 while retaining Node 20 runtime
  support. Add an independent Node 20 source/platform typecheck and a packed
  TypeScript consumer check to CI, with a negative control for newer APIs.

## 0.7.0 - 2027-01-02

Yaket now returns what Python YAKE returns by default. **Keywords and scores
change for many texts.** To fix Python's known mistakes, set
`improvements: true`.

### Upgrading

- Earlier fixes that departed from Python are now off by default: paragraph
  boundaries (also between the title and body of a document), trimmed stopwords,
  `does` separate from `doe`, positive scores, results for every feature set, and
  original case when `dedupLim` is 1 or more. Set `improvements: true` to turn
  them on.
- Recompute stored keywords and scores before comparing them with new ones.
- Coming from 0.5, also follow the [0.6 migration guide](docs/migration-bobbin-0.6.md)
  for the removed option names and `extract_keywords()`.

### Added

- Broader frozen and live Python parity coverage for multilingual raw prose,
  mixed scripts, and punctuation-spaced counterparts, including score checks.
  Dataset reports now check exact rank and score agreement as well as overlap.
- Refreshed Bobbin validation against its current adapter, testing both default
  extraction and opt-in improvements without changing its independent naive mode.
- Mutation-audit regressions for strategy composition, custom scorer inputs,
  sentence metadata isolation and virtual scoring.
- The `improvements` option and the `--improvements` CLI flag. Besides the fixes
  above they improve links, email addresses, curly apostrophes, combining accents
  and the Lithuanian and Slovak stopwords.
  [The list](docs/improvements.md) shows an example for each.

### Changed

- Upgrade the Vitest/coverage pair to 5.1.2 and the Stryker core/checker/runner
  trio to 10.3.0 together. Dependabot now groups these families for major
  updates too; TypeScript 7 remains deferred until lint peer support is ready.
  Development uses Node 22.19+; the built library still supports Node 20.
- Split sentences and words with the rules of `segtok`, like Python. This affects
  text with URLs, email addresses, HTML entities, words that start with a digit,
  curly apostrophes, initials or abbreviations. Extraction takes longer as a
  result, 9 to 24% in local runs.
- Rank near ties in Python's order on every JavaScript engine.
- Publish prerelease versions under the `next` npm tag.

### Fixed

- Replace the `�` characters in the Lithuanian and Slovak stopword lists with
  the letters that Python reads.
- Use the `noLang` fallback of static stopword providers, and read stopword
  strings as newline-separated words.
- Treat a missing document body as empty.
- Highlight phrases across line breaks, and respect combining marks at word
  boundaries.
- Remove quadratic work from sentence splitting, highlighting and similarity
  cache eviction.

## 0.6.2 - 2027-01-02

Security, extraction correctness, and release reliability fixes.

### Audit fixes

- Escape all source text in HTML highlights, including matched text and the
  no-match path. Custom wrappers remain trusted application markup.
- Preserve Date, boxed primitive and `toJSON()` metadata behavior during stable
  JSON serialization. Reject values without a JSON representation.
- Capture inherited document options and getters, and reject inherited legacy
  aliases consistently across single, batch and streaming extraction.
- Reject missing CLI string values and unknown arguments before extraction.
  Support `--option=value` for values that start with a dash.
- Refresh development dependencies and monitor npm updates with Dependabot.
  Run tooling on Node 22 and retain built-package smoke checks on Node 20.

### Extraction and verification

- Bound initialism scanning and delay result construction until selection
  when no filter or reranker needs the full list. Report sentence IDs for
  complete phrases only.
- Sort by finite score and first occurrence. Handle empty feature sets,
  multiple interior stopwords and wider windows. Reject nonfinite hook
  results and keep graph-derived scores current across repeated calls.
  These changes can affect scores and rankings.
- Keep paragraph boundaries, handle spaced periods and Unicode digits, and
  compare Unicode code points consistently. Refresh cache recency on hits.
- Snapshot batch and streaming options, including one-shot stopword lists.
  Preserve document identity across hook calls.
- Fix CLI invocation through installed symlinks and enable coverage thresholds.
  Add generated tests, live full-list multilingual checks, and replayable
  Everystate models. Manual releases now publish a verified archive from an
  isolated checkout and support [explicit recovery](docs/releasing.md).

### Changed

- The `python-parity` CI job now runs every Python-gated test file
  (`npm run test:python-parity`), not just `test/python-parity.test.ts`:
  `test/differential-fuzz.test.ts` and the randomized case in
  `test/seqm-parity.test.ts` had never run in any CI lane. The job sets
  `YAKET_REQUIRE_PYTHON_REFERENCE=1`, so a missing reference fails instead of
  skipping, and `test/python-parity-lane.test.ts` keeps the lane's file list in
  step with the gated files.
- The upstream YAKE reference is pinned to a commit and its Python dependencies
  to exact versions (`scripts/setup-python-parity.sh`,
  `scripts/python-parity-requirements.txt`) instead of cloning upstream HEAD.
- Release validation (`release.yml`) runs the Python parity lane as steps in
  its existing `verify-release` job (no new job).
- Package smoke moved out of Vitest into a post-build step
  (`npm run smoke:package`, part of `npm run verify`). It had rebuilt `dist/`
  with `tsc` inside a unit test that routinely exceeded Vitest's 5s default
  timeout under load.
- The Levenshtein cache-bound test uses an isolated 100-entry cache instead of
  filling the 20,000-entry module cache, so Stryker's initial dry run
  (`npm run test:mutation`) no longer fails on the 5s test timeout.
- The benchmark fetches its input from a pinned bobbin commit and checks its
  SHA-256, instead of reading bobbin's `main` branch.

## 0.6.1 - 2026-04-29

Release hardening and dependency refresh.

### Changed

- Updated development dependencies across Vitest, Cloudflare Workers tooling,
  Stryker, tsx, publint, fast-check, and Wrangler within the supported Node 20
  toolchain.
- Release automation now follows an npm-first manual model: GitHub Actions
  validates release tags only, while `npm run release:manual -- X.Y.Z`
  publishes npm before pushing the tag or creating the GitHub release.
- Benchmark scripts write to stdout by default; tracked benchmark reports are
  refreshed only via explicit `benchmark:write` scripts, which require Python
  YAKE reference output.
- Started the correctness-by-construction refactor with `parseYakeOptions()` /
  `YakeConfig`, candidate-construction tests, and a local `benchmark:core`
  with phase timings.

### Fixed

- `DataCore` now defaults direct usage to `windowSize: 1`, matching
  `KeywordExtractor` and the public docs. Shared public defaults now live in
  `DEFAULT_YAKE_OPTIONS`.
- Similarity cache keys no longer embed a literal NUL byte in `src/similarity.ts`,
  so text tooling no longer treats the file as binary.
- Invalid raw candidates no longer produce an empty `ComposedWord` sentinel;
  `tryBuildCandidate()` returns `null` and `buildCandidate()` throws.

## 0.6.0 - 2026-04-25

Multilingual parity, alias removal, and pluggable internals.

See `docs/migration-bobbin-0.6.md` for the migration recipe.

### Breaking

- The snake_case option aliases on `KeywordExtractorOptions` are removed:
  `lan`, `dedup_lim`, `dedup_func`, `windowsSize`, `window_size`. Use
  `language`, `dedupLim`, `dedupFunc`, and `windowSize`. Passing the old
  names — even via plain JS, JSON, or class prototypes — now throws a
  `TypeError` instead of silently falling back to defaults.
- The `extract_keywords()` Python-style method on `KeywordExtractor` is
  removed. Use `extractKeywords()` (or the standalone `extract()` /
  `extractKeywords()` helpers).
- The dedup-function value aliases (`leve`, `jaro_winkler`,
  `sequencematcher`) are removed. `dedupFunc` and `--dedup-func` now
  accept exactly `seqm`, `levs`, or `jaro` and throw a `TypeError` on
  anything else, naming the bad value and the accepted set.
- `KeywordExtractor.config.lan` was renamed to `.language`.
- `DataCore({ windowsSize })` was renamed to `DataCore({ windowSize })`.

### Added

- Multilingual head-parity locks against upstream Python YAKE 0.7.x for
  `pt`, `de`, `es`, `it`, `fr`, `nl`, `ru`, and `ar`. Two test layers:
  single-paragraph (`test/multilingual-parity.test.ts`) and a 21-document
  multi-language corpus (`test/multilingual-corpus.test.ts`, 168/210
  head slots locked).
- Per-language Yaket-vs-Python parity benchmark
  (`npm run benchmark:multilingual`, report at
  `docs/benchmarks/multilingual.md`).
- `sentenceSplitter` and `tokenizer` options on `KeywordExtractorOptions`
  so the `SentenceSplitter` and `Tokenizer` interfaces can be supplied
  independently of the combined `TextProcessor`.
- `createSimilarityCache({ maxSize? })` factory returning a typed
  `SimilarityCache` with `stats()`, `clear()`, and bounded `distance`,
  `ratio`, `sequence`, and `jaro` maps. All four similarity helpers
  (`Levenshtein.distance`, `Levenshtein.ratio`, `sequenceSimilarity`,
  `jaroSimilarity`) accept the cache as an optional final argument and
  memoize their results inside it.
- `similarityCache` option on `KeywordExtractor` for isolating cache
  state per worker / per request / per benchmark.
- `extractFromDocument`, `extractFromDocuments`, and
  `extractFromDocumentStream` document the same language-precedence
  rule (`options.language ?? document.language ?? "en"`).
- ASCII architecture diagram alongside the Mermaid one in
  `docs/architecture.md`.
- Bundle-size guardrail: `npm run bundle-size` writes
  `docs/benchmarks/bundle-size.md`; `test/bundle-size.test.ts` asserts
  the worker-target ESM bundle stays inside a 64 KiB gzipped budget and
  contains no Node built-ins.
- Mutation-testing baseline at 68.77 % captured in
  `docs/audits/mutation-testing-2026-04-26.md`. `npm run test:mutation`
  finishes in ~8 minutes thanks to `coverageAnalysis: "perTest"`.
- Migration guide at `docs/migration-bobbin-0.6.md`.
- Lemmatization evaluation at `docs/lemmatization-evaluation.md`.

### Changed

- `dedupFunc` rejects unknown values with a clear `TypeError` instead of
  silently aliasing them to a default.
- `createSimilarityCache({ maxSize })` validates that `maxSize` is a
  positive integer; `0`, negatives, `NaN`, `Infinity`, and non-integers
  throw a `RangeError`.
- The bundle-leak guard now uses esbuild's import graph (the metafile)
  plus a regex pass over the bundle text for literal-prefix
  `import("node:*")` / `require("node:*")` calls. A shared list of
  forbidden built-ins powers both the `bundle-size` script and its test.
- `npm run typecheck` covers `src/`, `scripts/`, and `test/` — the
  build `tsconfig.json` plus a new `tsconfig.tooling.json`.

### Fixed

- Portuguese ranking drift in upstream `test_n3_PT`. The tokenizer now
  matches segtok behavior when a sentence closer is the last token of
  the input (`Histórias."` → `[Histórias, ., "]`). Yaket exact-matches
  the upstream YAKE 9-element prefix for `test_n3_PT` and 10/10 head
  parity on the multilingual paragraphs for de/fr/it/pt/nl/ru.
- Document-pipeline language precedence is now consistent across
  `extractFromDocument`, `extractFromDocuments`, and
  `extractFromDocumentStream`. The explicit option wins everywhere
  (previously batch/stream let `document.language` win while
  single-document let `options.language` win).
- Document hook contexts (`beforeExtractText`, `afterExtractKeywords`)
  report the same language the underlying extractor used. Previously
  the batch/stream cache could build the extractor with one language
  while the hooks saw another.

## 0.5.3 - 2026-04-18

Release workflow and documentation alignment update.

### Changed

- aligned release-facing docs with the current Bobbin validation and npm publish behavior
- kept the browser demo pinned to the current published package version

### Fixed

- release workflow npm-token gating so tag pushes can complete the GitHub release flow without workflow-definition failures

### Notes

- npm publishing continues to depend on `NPM_TOKEN` being configured in GitHub Actions secrets

## 0.5.2 - 2026-04-18

Parity, ordering, and documentation consistency update.

### Changed

- clarified that `keyword` preserves source-text surface case while `normalizedKeyword` remains the normalized comparison key
- updated README, API reference, algorithm-drift notes, and TODO tracking so the current parity position is described consistently
- kept lemmatization hook-only by design and documented unsupported upstream-style string backend selectors more clearly

### Fixed

- sentence splitting drift that incorrectly merged sentences when the next sentence started with a lowercase token
- near-tie ordering for adjacent sliding 3-gram candidates such as `Kaggle data science` vs `Google Kaggle data`
- documentation drift around known ordering issues, which are now fixed for the tracked English parity cases
- tokenizer drift around abbreviation tokens, ellipses, guillemet boundaries, Arabic question-mark attachment, and parenthetical sentence endings
- Bobbin adapter leakage where unigram components of stronger multi-word entity phrases could survive into Bobbin topic extraction
- Unicode-sensitive `seqm` drift on emoji-containing candidate pairs caused by UTF-16 length/slice differences

### Added

- document pipeline `beforeExtractText` and `afterExtractKeywords` hooks
- stable serialization helpers for document keyword results plus serialized-byte estimation
- broader property coverage for Unicode, emoji, CJK, long-document, and dedup/similarity invariants
- Python-backed differential fuzz coverage for mutated fixture texts
- lightweight heap-delta reporting in benchmark scripts

### Notes

- Yaket now passes the Bobbin YAKE, topic-extractor, topic-system, and extraction-quality tests in the Bobbin reference checkout when wired in through the Bobbin adapter
- the remaining tracked multilingual parity gap is the Portuguese ranking drift captured in upstream `test_n3_PT`
- preserving original keyword case is intentional behavior in Yaket, even where upstream YAKE lowercases output in some no-dedup paths

## 0.4.0 - 2026-04-16

Extensibility, documentation, and benchmark expansion release.

### Added

- first-class `singleWordScorer` and `multiWordScorer` hooks for replacing the internal YAKE scoring formulas
- canonical `YakeOptions` and `YakeResult` public aliases
- short `extract()` helper as a concise alias for `extractKeywords()`
- richer stopword controls via `STOPWORDS`, `bundledStopwordTexts`, `createStopwordSet()`, and `createStaticStopwordProvider()`
- API reference, use-case guide, algorithm-drift guide, and contribution guide
- interactive browser demo and GitHub Pages workflow
- Inspec and SemEval benchmark script and benchmark report support
- red-green tests for scorer hooks, option precedence, and representative `seqm` parity examples

### Changed

- canonical option precedence now favors `language`, `dedupLim`, `dedupFunc`, and `windowSize` while still accepting legacy aliases for compatibility
- documentation now reflects the expanded tuning surface and clearer separation between current capabilities and deferred work

### Notes

- the remaining largest parity risks are still tokenizer drift from upstream `segtok` behavior and edge-case `seqm` heuristics
- broader Unicode/CJK/emoji fuzzing and broader multilingual verification remain intentionally deferred in `TODO.md`

## 0.3.0 - 2026-04-16

Stability and release-quality update.

### Changed

- aligned the direct `esbuild` dependency with the current Vitest/Vite toolchain
- refreshed and corrected the lockfile so `npm ci` works reliably in GitHub Actions
- relaxed golden fixture score comparisons to tolerate tiny cross-platform floating-point differences while keeping keyword order and metadata exact
- improved verification confidence across GitHub Actions, package validation, and release publishing

### Fixed

- GitHub Actions install failures caused by `package.json` and `package-lock.json` drift
- cross-platform CI failures caused by exact floating-point equality in golden fixture tests
- release flow inconsistencies between GitHub and npm package metadata

## 0.2.0 - 2026-04-16

Release alignment update for GitHub and npm readiness.

### Changed

- bumped the project version from `0.1.0` to `0.2.0`
- added npm-facing package metadata for repository, homepage, bugs, engines, and publish config
- published the package on npm as `@ade_oshineye/yaket`
- tightened installation and documentation wording so it matches the scoped npm package

### Notes

- GitHub releases and package metadata now align on `0.2.0`

## 0.1.0 - 2026-04-16

Initial public release.

### Added

- YAKE-compatible TypeScript core extraction pipeline with `KeywordExtractor`, `DataCore`, `SingleWord`, and `ComposedWord`
- bundled stopwords and JS-native tokenization/sentence-splitting utilities
- Bobbin-compatible adapter output and document-oriented pipeline helpers
- optional hooks for text processing, normalization, similarity, scoring, and filtering
- CLI, text highlighting, cache diagnostics, and Cloudflare Worker runtime coverage
- Python parity tests, golden fixtures, property-based tests, benchmark harness, and package validation
- architecture, integration, audit, and benchmark documentation

### Notes

- The current biggest parity risks remain `seqm` similarity behavior and tokenizer drift from Python YAKE's `segtok`-based flow.
- Deferred work is tracked in `TODO.md`.
