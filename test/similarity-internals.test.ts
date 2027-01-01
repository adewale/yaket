import { describe, expect, it } from "vitest";

import { aggressivePreFilter, countSpaces, sequenceSimilarity, trigrams } from "../src/similarity.js";

describe("similarity internal helpers", () => {
  it("builds overlapping character trigrams exactly", () => {
    expect([...trigrams([..."abcd"])]).toEqual(["abc", "bcd"]);
    expect([...trigrams([..."ab"])]).toEqual([]);
  });

  it("scales short character overlap by the shorter length ratio", () => {
    expect(sequenceSimilarity("ab", "abc")).toBeCloseTo(4 / 9, 14);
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

  it("accepts identical candidates before other prefilter checks", () => {
    expect(aggressivePreFilter("same", "same")).toBe(true);
  });

  it("rejects candidates with excessive length skew", () => {
    expect(aggressivePreFilter("ab", "ab123456z")).toBe(false);
    expect(aggressivePreFilter("ab123z", "ab123456z")).toBe(true);
  });

  it("rejects long candidates with mismatched boundaries", () => {
    expect(aggressivePreFilter("abcd", "xbcd")).toBe(false);
    expect(aggressivePreFilter("abcd", "abce")).toBe(false);
    expect(aggressivePreFilter("ab", "xb")).toBe(true);
  });

  it("rejects long candidates with mismatched two-character prefixes", () => {
    expect(aggressivePreFilter("abcd", "axcd")).toBe(false);
    expect(aggressivePreFilter("abxd", "abyd")).toBe(true);
    expect(aggressivePreFilter("abc", "abc")).toBe(true);
    expect(aggressivePreFilter("abc", "accc")).toBe(false);
    expect(aggressivePreFilter("ac", "abbc")).toBe(true);
  });

  it("rejects candidates with substantially different word counts", () => {
    expect(aggressivePreFilter("alpha beta gamma", "alpha beta")).toBe(true);
    expect(aggressivePreFilter("alpha beta gamma", "alpha")).toBe(false);
  });
});
