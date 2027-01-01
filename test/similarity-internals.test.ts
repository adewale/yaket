import { describe, expect, it } from "vitest";

import { extractKeywordDetails } from "../src/KeywordExtractor.js";
import { countSpaces, createSimilarityCache, sequenceSimilarity, trigrams } from "../src/similarity.js";

describe("similarity internal helpers", () => {
  it("builds overlapping character trigrams exactly", () => {
    expect([...trigrams([..."abcd"])]).toEqual(["abc", "bcd"]);
    expect([...trigrams([..."ab"])]).toEqual([]);
  });

  it("scales short character overlap by the shorter length ratio", () => {
    expect(sequenceSimilarity("ab", "abc")).toBeCloseTo(4 / 9, 14);
  });

  it("scores two empty candidates as identical", () => {
    expect(sequenceSimilarity("", "")).toBe(1);
  });

  it("ignores empty words but retains trailing spaces in the trigram score", () => {
    // One real word on each side, identical character sets and three shared trigrams out of four.
    expect(sequenceSimilarity("data ", "data  ")).toBeCloseTo(0.3 * (5 / 6) + 0.2 + 0.5 * (3 / 4), 14);
  });

  it("deduplicates a repeated word in either order without relying on a reversed cache hit", () => {
    expect(sequenceSimilarity("data", "data data", createSimilarityCache())).toBe(1);
    expect(sequenceSimilarity("data data", "data", createSimilarityCache())).toBe(1);
    const results = extractKeywordDetails("data data", { similarityCache: createSimilarityCache() });
    expect(results.map((result) => result.keyword)).toEqual(["data data"]);
  });

  it("uses the word shortcut for strong overlap and rejects an exact 2/5 tie", () => {
    expect(sequenceSimilarity("alpha beta delta", "alpha gamma delta")).toBe(0.5);
    const left = "alpha beta delta";
    const right = "alpha gamma zeta delta";
    // Two of the five distinct words overlap. Exactly 0.4 uses the trigram fallback.
    // Length ratio is 16/22, character Jaccard is 8/12, trigram Jaccard is 11/23.
    expect(sequenceSimilarity(left, right)).toBeCloseTo(0.3 * (16 / 22) + 0.2 * (8 / 12) + 0.5 * (11 / 23), 14);
    expect(sequenceSimilarity("alpha  beta", "alpha beta")).toBe(1);
  });

  it("counts only literal spaces", () => {
    expect(countSpaces("alpha beta  gamma\t delta")).toBe(4);
    expect(countSpaces("alphabetagamma")).toBe(0);
  });

  it("allows exactly 40% of the longer length and rejects anything shorter", () => {
    // The same character set and matching endpoints isolate the length cutoff.
    expect(sequenceSimilarity("ab", "abbbb")).toBeCloseTo(0.3 * (2 / 5) + 0.2, 14);
    expect(sequenceSimilarity("ab", "abbbbb")).toBe(0);
  });

  it("rejects long candidates with mismatched boundaries", () => {
    // A two-character candidate skips the separate two-character prefix check.
    expect(sequenceSimilarity("ab", "xxxb")).toBe(0);
    expect(sequenceSimilarity("abcd", "abce")).toBe(0);
    expect(sequenceSimilarity("ab", "xb")).toBeGreaterThan(0);
  });

  it("rejects long candidates with mismatched two-character prefixes", () => {
    expect(sequenceSimilarity("abcd", "axcd")).toBe(0);
    expect(sequenceSimilarity("abxd", "abyd")).toBeGreaterThan(0);
    expect(sequenceSimilarity("abc", "accc")).toBe(0);
    expect(sequenceSimilarity("ac", "abbc")).toBeGreaterThan(0);
  });

  it("rejects candidates with substantially different word counts", () => {
    expect(sequenceSimilarity("alpha beta gamma", "alpha beta")).toBeGreaterThan(0);
    expect(sequenceSimilarity("alpha beta gamma", "alpha")).toBe(0);
  });
});
