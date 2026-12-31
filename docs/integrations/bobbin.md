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

## Migrating to Yaket 0.6

If Bobbin is already on Yaket 0.5.x, the 0.6 release removes the snake_case
option aliases and the `extract_keywords()` method. Follow
`docs/migration-bobbin-0.6.md` for the full recipe — it is a one-pass
rename, with no behavior change on the canonical API.

If Bobbin only consumes Yaket through `extractYakeKeywords()`, the upgrade
is a version bump with no code changes.

## Validated migration

[Bobbin at 0a94fe9](https://github.com/adewale/bobbin/tree/0a94fe9b00562e9701b8eb89f02b5aa1ea1966bb)
declares Yaket 0.4.x. Its runtime adapter writes to `extractor.config.top`
and `extractor.config.n`, which TypeScript rejects on the current readonly
configuration. Construct each extractor with `{ top, n }` and the existing
strategy options. Reuse a cached extractor only when both limits match.
Replacing the entry on a mismatch keeps one extractor per mode.

With the local Yaket build installed in an isolated Bobbin checkout, this
adapter change passed type checking and all 201 tests in 13 Worker files.
The checks used Bobbin's existing modes and the following commands.

```sh
npm run typecheck
npm test -- --maxWorkers=1 src/services/yake*.test.ts \
  src/services/topic-extractor*.test.ts src/services/topic-system.test.ts \
  src/services/topic-quality*.test.ts src/services/extraction-quality.test.ts \
  src/services/taxonomy.test.ts src/services/topic-normalize.test.ts
```

Keep Bobbin's separate naive mode for this migration. In a separate experiment,
replacing that implementation with the Yaket wrapper changed the number
of rejected duplicate slugs in `topic-extractor.test.ts`. The remaining
200 tests passed. Review that diagnostic before changing the mode's semantics.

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
