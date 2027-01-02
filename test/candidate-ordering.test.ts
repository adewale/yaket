import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { compareCandidates } from "../src/KeywordExtractor.js";
import { extract } from "../src/index.js";

const phrases = ["alpha beta gamma", "beta gamma delta", "gamma delta epsilon"];
function candidates(scores: number[]) {
  return scores.map((h, order) => ({ uniqueKw: phrases[order]!, size: 3, h, order }));
}

describe("candidate ordering", () => {
  it("resolves equal sliding trigrams by insertion order without a cycle", () => {
    const ranked = candidates([1, 1, 1]);
    expect([...ranked].reverse().sort(compareCandidates)).toEqual(ranked);
    const keywords = extract("alpha beta gamma delta epsilon", {
      n: 3, top: 3, multiWordScorer: { score: (c) => 4 - c.size },
    });
    expect(keywords.map(([keyword]) => keyword)).toEqual(phrases);
  });

  it("orders distinct scores even when their difference is below 1e-15", () => {
    const higher = { h: 1 + Number.EPSILON, order: 0, size: 1, uniqueKw: "alpha" };
    const lower = { h: 1, order: 1, size: 1, uniqueKw: "beta" };
    expect(compareCandidates(higher, lower)).toBeGreaterThan(0);
  });

  it("gives the same ascending order for every permutation, including nearly equal scores", async () => {
    const score = fc.oneof(
      fc.integer({ min: 0, max: 8 }).map((n) => 1 + n * Number.EPSILON),
      fc.double({ noNaN: true, noDefaultInfinity: true }),
    );
    await fc.assert(fc.property(fc.tuple(score, score, score), (scores) => {
      const items = candidates(scores);
      // Stable numeric sort starts in insertion order, independent of the comparator.
      const expected = [...items].sort((a, b) => a.h - b.h);
      for (const first of items) {
        const rest = items.filter((item) => item !== first);
        expect([first, ...rest].sort(compareCandidates)).toEqual(expected);
        expect([first, ...rest.reverse()].sort(compareCandidates)).toEqual(expected);
        expect(compareCandidates(first, first)).toBe(0);
      }
    }));
  });
});
