import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { createSimilarityCache, jaroSimilarity, Levenshtein, levenshteinSimilarity, sequenceSimilarity } from "../src/index.js";

const text = fc.array(fc.constantFrom("a", "b", " ", "é", "中", "𐐀", "🙂", "🚀", "\0", "\ud83d"), { maxLength: 12 })
  .map((chars) => chars.join(""));

const letter = fc.constantFrom(..."abcdéø中日אבش🙂🚀𐐨");
const distinct = fc.uniqueArray(letter, { minLength: 5, maxLength: 12 });

describe("Unicode similarity", () => {
  it("counts supplementary characters once for both edit distance and normalization", () => {
    expect(Levenshtein.distance("🙂", "a")).toBe(1);
    expect(Levenshtein.distance("", "🙂🚀")).toBe(2);
    expect(levenshteinSimilarity("🙂", "a")).toBe(0);
    expect(Levenshtein.ratio("a🙂", "a🚀")).toBe(0.5);
  });

  it("does not match a shared UTF-16 surrogate in Jaro or sequence similarity", () => {
    expect(jaroSimilarity("🙂", "🚀")).toBe(0);
    expect(jaroSimilarity("a🙂", "a🚀")).toBeCloseTo(2 / 3, 14);
    expect(sequenceSimilarity("\ud83d", "🙂", createSimilarityCache())).toBe(0);
    expect(sequenceSimilarity("🙂", "\ud83d", createSimilarityCache())).toBe(0);
  });

  it("counts whole transpositions like the upstream Jaro implementation", () => {
    expect(jaroSimilarity("abcxxx", "bcaxxx")).toBeCloseTo(17 / 18, 14);
  });

  it("counts one transposition inside the Jaro window and two misses just outside", async () => {
    await fc.assert(fc.property(distinct, (chars) => {
      const n = chars.length;
      const swap = (i: number) => {
        const other = [...chars];
        [other[0], other[i]] = [chars[i]!, chars[0]!];
        return jaroSimilarity(chars.join(""), other.join(""), createSimilarityCache());
      };
      // Unique characters leave no alternative matches for the displaced pair.
      const outside = Math.floor(n / 2);
      expect(swap(outside - 1)).toBeCloseTo(1 - 1 / (3 * n), 14);
      expect(swap(outside)).toBeCloseTo(1 - 4 / (3 * n), 14);
    }));
  });

  it("scores a single interior change by the exact lost character and three lost trigrams", async () => {
    await fc.assert(fc.property(distinct, (chars) => {
      const n = chars.length;
      const other = [...chars];
      other[2] = "z"; // absent from the generator, with two neighbours on either side
      // Each union has n+1 elements. The intersections have n-1 and n-5.
      const expected = 0.3 + 0.2 * (n - 1) / (n + 1) + 0.5 * (n - 5) / (n + 1);
      expect(sequenceSimilarity(chars.join(""), other.join(""), createSimilarityCache())).toBeCloseTo(expected, 14);
    }));
  });

  it("recognizes a repeated word across whitespace in both cold comparison orders", async () => {
    const word = fc.array(letter, { minLength: 2, maxLength: 12 }).map((chars) => chars.join(""));
    await fc.assert(fc.property(word, fc.constantFrom(" ", "\t", "\n", "\u00a0"), (single, gap) => {
      const repeated = single + gap + single;
      expect(sequenceSimilarity(single, repeated, createSimilarityCache())).toBe(1);
      expect(sequenceSimilarity(repeated, single, createSimilarityCache())).toBe(1);
      expect(sequenceSimilarity(single, single + "  " + single, createSimilarityCache())).toBe(0);
    }));
  });

  it("handles very unequal lengths without recursion", () => {
    expect(Levenshtein.distance("api", "x".repeat(20_000))).toBe(20_000);
    // A matching suffix still counts even when the length ratio is below 0.3.
    expect(levenshteinSimilarity("enterprise 🙂 你好", "🙂 你好")).toBeCloseTo(4 / 15, 14);
  });

  it("agrees with a full edit matrix over Unicode code points", async () => {
    await fc.assert(fc.property(text, text, (left, right) => {
      const a = [...left];
      const b = [...right];
      const distance = referenceDistance(a, b);
      const length = Math.max(a.length, b.length);
      const ratio = length === 0 ? 1 : 1 - distance / length;
      const cache = createSimilarityCache();
      expect(Levenshtein.distance(left, right, cache)).toBe(distance);
      expect(Levenshtein.ratio(left, right, cache)).toBe(ratio);
      expect(levenshteinSimilarity(right, left, createSimilarityCache())).toBe(ratio);
    }));
  });

  it("keeps scores symmetric with independent caches and on reversed hits", async () => {
    await fc.assert(fc.property(text, text, (left, right) => {
      for (const compare of [levenshteinSimilarity, jaroSimilarity, sequenceSimilarity]) {
        const cache = createSimilarityCache();
        const score = compare(left, right, cache);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(1);
        expect(compare(right, left, cache)).toBe(score);
        expect(compare(right, left, createSimilarityCache())).toBe(score);
      }
    }));
  });
});

function referenceDistance(a: string[], b: string[]): number {
  const matrix = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => i + j));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      matrix[i]![j] = a[i - 1] === b[j - 1]
        ? matrix[i - 1]![j - 1]!
        : 1 + Math.min(matrix[i - 1]![j]!, matrix[i]![j - 1]!, matrix[i - 1]![j - 1]!);
    }
  }
  return matrix[a.length]![b.length]!;
}
