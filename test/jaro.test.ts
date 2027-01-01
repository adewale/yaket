import { expect, it } from "vitest";

import { computeJaro, countJaroTranspositions, createSimilarityCache, jaroSimilarity } from "../src/similarity.js";

it("requires an equal character before counting a Jaro match", () => {
  expect(jaroSimilarity("a", "b", createSimilarityCache())).toBe(0);
});

it("advances past a gap without reusing an earlier Jaro match", () => {
  // Three matches (a, b, c) in order, with no transpositions.
  expect(jaroSimilarity("axbc", "aybc", createSimilarityCache())).toBeCloseTo(5 / 6, 14);
});

it("rejects a missing Jaro match when the second input is exhausted", () => {
  expect(() => countJaroTranspositions(["a", "b"], ["a", undefined], 2))
    .toThrow("Jaro match counts disagree");
});

it("skips unmatched tails once all possible matches are accounted for", () => {
  const long = new Array<string>(4096).fill("x");
  long[0] = "a";
  Object.defineProperty(long, 1, {
    get() { throw new Error("Scanned past the last match"); },
  });
  expect(computeJaro(long, ["a"])).toBeCloseTo((1 / long.length + 2) / 3, 14);
  expect(countJaroTranspositions(["a"], long, 1)).toBe(0);
});
