import { describe, expect, it } from "vitest";

import { createSimilarityCache, jaroSimilarity, Levenshtein } from "../src/similarity.js";

// Observe the sizes requested by new Array(n) and Array.from({ length: n })
// during one synchronous comparison. Wall-clock and heap deltas depend on CI load.
function measure(compare: () => number) {
  const sizes: number[] = [];
  const original = Array;
  try {
    globalThis.Array = new Proxy(original, {
      construct(target, args) {
        const array = Reflect.construct(target, args);
        sizes.push(array.length);
        return array;
      },
    });
    return { score: compare(), sizes };
  } finally {
    globalThis.Array = original;
  }
}

describe("similarity workspace", () => {
  const short = "api";
  const long = "x".repeat(4096);

  it("uses a single edit row sized by the shorter input in either order", () => {
    // A warm cache would hide the allocation on the second call.
    for (const [a, b] of [[short, long], [long, short]] as const) {
      const cache = createSimilarityCache();
      expect(measure(() => Levenshtein.distance(a, b, cache))).toEqual({
        score: long.length, sizes: [short.length + 1],
      });
    }
  });

  it("preallocates a Jaro match array for each nonempty input", () => {
    const cache = createSimilarityCache();
    expect(measure(() => jaroSimilarity(short, long, cache))).toEqual({
      score: 0, sizes: [short.length, long.length],
    });
  });

  it("does not rebuild the edit row or match arrays on reversed cache hits", () => {
    const cache = createSimilarityCache();
    for (const compare of [Levenshtein.distance, jaroSimilarity]) {
      const score = compare(short, long, cache);
      expect(measure(() => compare(long, short, cache))).toEqual({ score, sizes: [] });
    }
  });

  it("skips the edit row and both Jaro match arrays when either input is empty", () => {
    for (const [a, b] of [["", long], [long, ""]] as const) {
      const cache = createSimilarityCache();
      expect(measure(() => Levenshtein.distance(a, b, cache))).toEqual({ score: long.length, sizes: [] });
      expect(measure(() => jaroSimilarity(a, b, cache))).toEqual({ score: 0, sizes: [] });
    }
  });
});
