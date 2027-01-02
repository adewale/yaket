# Using Yaket In Bobbin

This guide shows how Bobbin can adopt Yaket without rewriting its topic system.

## Goal

Replace Bobbin's current YAKE-like keyword extractor with Yaket while preserving Bobbin's higher-level topic logic.

Keep these layers separate:

1. Yaket extracts ranked keywords.
2. Bobbin continues to own:
   - entity detection
   - noise filtering
   - topic normalization
   - topic merge rules

## Compatibility API

Yaket exports a Bobbin-compatible wrapper:

```ts
import { extractYakeKeywords } from "@ade_oshineye/yaket";

const keywords = extractYakeKeywords(text, 5, 3);
```

This wrapper preserves the current Bobbin-style shape:

```ts
type BobbinYakeResult = {
  keyword: string;
  score: number;
};
```

Notes:

1. `n` maps to result count.
2. `maxNgram` maps to maximum keyword length.
3. returned keywords are lowercased to match Bobbin's current expectations.

## Migrating to Yaket 0.7

This is a behavior migration, not just a version bump. Yaket 0.7 defaults to
Python YAKE behavior, including known mistakes. Keywords, scores and near-tie
ordering can change. Segtok-compatible sentence splitting and tokenization
also differ from earlier Yaket versions.

Set `improvements: true` on `KeywordExtractor` to opt into the fixes described
in [Improvements](../improvements.md), including paragraph boundaries,
positive scores, stopword fixes and better URL/email handling. It does **not**
restore every earlier ranking. Custom text processors and stopword providers
still replace the built-ins; the option does not override Bobbin's strategies.

Coming from 0.4/0.5, also apply the
[0.6 API migration](../migration-bobbin-0.6.md): removed aliases are rejected
at runtime as well as by TypeScript. The canonical wrapper signature remains
compatible, but that does not imply unchanged extraction results in 0.7.

## Validated migration

### Versions and isolation

Validation used the latest available Bobbin `origin/main` at
[`3286d654ccff5a7c78c0616fee07254fae7d5610`](https://github.com/adewale/bobbin/tree/3286d654ccff5a7c78c0616fee07254fae7d5610),
which declares `@ade_oshineye/yaket: ^0.4.0` and locks 0.4.0. Yaket was the
local **0.7.0** build at
[`dca1804e7bca547b6de4773143443a92fe483768`](https://github.com/adewale/yaket/tree/dca1804e7bca547b6de4773143443a92fe483768),
packed after `npm run build`. This was **not** a registry-installed 0.7 release:
`npm view @ade_oshineye/yaket version dist-tags --json` reported only
`latest: 0.5.3` at validation time.

A separate bare clone and detached worktree under `/tmp` kept the original
`../bobbin` checkout untouched. Dependencies and adapter experiments were
installed only in that temporary worktree. The environment was Node
26.13.1, npm 11.20.0 and Bobbin's locked Vitest 4.1.11.

To reproduce from the Yaket checkout without updating an existing Bobbin tree:

```sh
validation_dir=$(mktemp -d /tmp/yaket-bobbin-validation.XXXXXX)
git clone --bare https://github.com/adewale/bobbin.git "$validation_dir/bobbin.git"
git --git-dir="$validation_dir/bobbin.git" worktree add --detach \
  "$validation_dir/bobbin" 3286d654ccff5a7c78c0616fee07254fae7d5610
npm run build
npm pack --ignore-scripts --pack-destination "$validation_dir"
cd "$validation_dir/bobbin"
npm ci
npm install --save-exact "$validation_dir/ade_oshineye-yaket-0.7.0.tgz"
```

### Required versus optional adapter changes

The previously required readonly-config fix is **already merged** in Bobbin
(commit `93980f4`, included in the validated revision). The adapter constructs
extractors with `{ top, n }` and the existing strategies, reuses a cached
extractor only when both limits match, and replaces the entry otherwise.
No further adapter changes were necessary to typecheck or pass the tests
below with Yaket 0.7's default behavior. No removed aliases remain in its
Yaket adapter.

A separate opt-in experiment added just this option to
`createBobbinYaketExtractor()` in `src/services/yake-runtime.ts`:

```ts
const options: KeywordExtractorOptions = {
  top,
  n,
  language: "en",
  improvements: true,
  // Keep Bobbin's existing strategy options here.
};
```

This enables the fixes for `yaket_bobbin` and `episode_hybrid`. In particular,
Bobbin uses `windowSize: 2` and a score-based candidate filter, so the choice
of Python-compatible versus positive scoring matters to topic selection.
The raw `yaket` mode still calls `extractYakeKeywords(text, n, maxNgram)`;
that wrapper has **no improvements argument** and remains Python-compatible
by default. Enabling improvements for raw mode would require a separate
Bobbin adapter using the options-based API while retaining the wrapper's
lowercasing, overfetch and unigram suppression. That change was not made or
validated here. Keep `naive` as Bobbin's independent implementation; neither
validation replaced it with Yaket.

### Checks and results

Both configurations passed independently:

| Configuration | Typecheck | Extraction/topic Workers | Mode-aware pipeline Workers |
| --- | --- | --- | --- |
| Unchanged adapter, 0.7 defaults | Passed | 201 tests / 13 files | 4 tests / 2 files |
| `improvements: true` for tuned modes only | Passed | 201 tests / 13 files | 4 tests / 2 files |

The commands, run inside the temporary Bobbin worktree, were:

```sh
npm run typecheck
npm test -- --maxWorkers=1 src/services/yake*.test.ts \
  src/services/topic-extractor*.test.ts src/services/topic-system.test.ts \
  src/services/topic-quality*.test.ts src/services/extraction-quality.test.ts \
  src/services/taxonomy.test.ts src/services/topic-normalize.test.ts
npm test -- --maxWorkers=1 src/jobs/topic-audit.test.ts \
  src/jobs/pipeline-characterization.test.ts
```

Bobbin's test script selects the Cloudflare `workers` project. These checks
exercise its existing modes and representative fixtures, not the full suite,
production data or deployment. Passing them does not prove unchanged rankings
or improved production topic quality; some assertions check only shape or
relative quality.

### Remaining adoption work

1. Publish/obtain the intended 0.7 package, then update Bobbin's manifest and
   lockfile. Do not ship the temporary tarball's `file:` dependency.
2. Choose the behavior policy explicitly: Python-compatible defaults, or
   improvements for the tuned modes (with a separate decision for raw mode).
3. Recompute/review stored keywords and scores and rebaseline topic-quality
   and pipeline metrics on representative newsletters before comparing old
   and new extraction. Do not assume `improvements: true` is a 0.4 compatibility
   mode.
4. Run broader Bobbin validation before deployment. The temporary install also
   reported 11 dependency audit findings (5 moderate, 5 high, 1 critical);
   those were not investigated or fixed by this integration check.

## Example integration

Bobbin's `extractTopics()` flow can stay structurally the same:

```ts
import { extractYakeKeywords } from "@ade_oshineye/yaket";

const yakeResults = extractYakeKeywords(cleanText, maxTopics * 2, 3);

for (const kw of yakeResults) {
  const normalized = normalizeTerm(kw.keyword);
  const slug = slugify(normalized);
  if (!slug || usedSlugs.has(slug) || isNoiseTopic(normalized)) {
    continue;
  }

  usedSlugs.add(slug);
  result.push({ name: normalized, slug, score: kw.score });
}
```

## What should not move into Yaket

Do not move these Bobbin-specific rules into Yaket core:

1. newsletter-specific noise words
2. topic taxonomy decisions
3. heuristic entity promotion
4. merge rules across entity and keyword layers

Those belong in Bobbin, not in the extraction library.
