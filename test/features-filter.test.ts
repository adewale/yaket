import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { VALID_FEATURE_NAMES } from "../src/features.js";
import { extractKeywordDetails, extractKeywords } from "../src/index.js";

const text = "Cloudflare Workers run JavaScript at the edge. Modern edge runtimes shrink the gap between developers and the people who use their software.";

describe("YAKE feature-filter option", () => {
  it.each([NaN, Infinity, -Infinity])("rejects non-finite hook scores (%s) before ranking", (score) => {
    expect(() => extractKeywords("data science", { singleWordScorer: { score: () => score } }))
      .toThrow(/singleWordScorer.*finite/);
    expect(() => extractKeywords("data science", { multiWordScorer: { score: () => score } }))
      .toThrow(/multiWordScorer.*finite/);
  });

  it("keeps all feature subsets finite and positive, even without a denominator feature", () => {
    for (let mask = 0; mask < 2 ** VALID_FEATURE_NAMES.length; mask += 1) {
      const features = VALID_FEATURE_NAMES.filter((_, index) => (mask & (1 << index)) !== 0);
      const entries = extractKeywords("data science", { features, improvements: true });
      expect(entries).toHaveLength(3);
      for (const [, score] of entries) {
        expect(Number.isFinite(score) && score > 0, JSON.stringify(features)).toBe(true);
      }
    }
    expect(extractKeywords("data science", { features: [], improvements: true })).toEqual([
      ["data science", 1 / 3], ["data", 1 / 2], ["science", 1 / 2],
    ]);
  });

  it("scores long phrases and repeated stopwords across feature subsets and window sizes", async () => {
    await fc.assert(fc.property(
      fc.array(fc.constantFrom("alpha", "the", "and", "of", "beta", "and"), { maxLength: 18 }),
      fc.integer({ min: 1, max: 8 }),
      fc.integer({ min: 1, max: 7 }),
      fc.subarray([...VALID_FEATURE_NAMES]),
      (words, n, windowSize, features) => {
        const input = ["alpha", "and", "beta", "and", ...words, "beta"].join(" ");
        const entries = extractKeywords(input, { n, windowSize, features, top: 200, dedupLim: 1, improvements: true });
        expect(entries.length).toBeGreaterThanOrEqual(2);
        expect(entries.every(([, score]) => Number.isFinite(score) && score > 0)).toBe(true);
      },
    ));
  });

  it.each([
    ["data and science and science", { windowSize: 3 }, "data and science"],
    ["data and science and technology", { windowSize: 4 }, "data and science"],
    ["theory of the mind, theory, mind, theory, mind, theory, mind.", { n: 4 }, "theory of the mind"],
  ] as const)("avoids zero and negative scores in %s", (input, options, phrase) => {
    const entry = extractKeywords(input, { ...options, improvements: true }).find(([keyword]) => keyword === phrase);
    expect(entry?.[1]).toBeGreaterThan(0);
    expect(Number.isFinite(entry?.[1])).toBe(true);
  });

  it("default features=null computes the full YAKE score", () => {
    const baseline = extractKeywordDetails(text, { language: "en", n: 2, top: 10 });
    expect(baseline.length).toBeLessThanOrEqual(10);
    expect(baseline.length).toBeGreaterThanOrEqual(5);
    // All scores are positive and finite under the full feature set.
    expect(baseline.every((entry) => entry.score > 0 && Number.isFinite(entry.score))).toBe(true);
    // Defaults must put the strong proper-noun phrase near the top.
    expect(baseline.slice(0, 3).map((entry) => entry.normalizedKeyword)).toContain("cloudflare workers");
  });

  it("features=[] produces a different ranking than the default features=null", () => {
    const baseline = extractKeywords(text, { language: "en", n: 2, top: 10 });
    const noFeatures = extractKeywords(text, { language: "en", n: 2, top: 10, features: [] });

    // With no features computed, every SingleWord uses the placeholder defaults
    // (wcase=0, wfreq=0, wpos=1, wrel=1, wspread=0). That changes the H formula
    // for every candidate, so the ranking must differ from the full-feature run.
    expect(noFeatures.map(([keyword]) => keyword)).not.toEqual(baseline.map(([keyword]) => keyword));
  });

  it("features=['wfreq'] only computes wfreq and leaves the rest at their defaults", () => {
    const wfreqOnly = extractKeywords(text, { language: "en", n: 2, top: 10, features: ["wfreq"] });
    const noFeatures = extractKeywords(text, { language: "en", n: 2, top: 10, features: [] });

    // Selecting a single feature must produce a *different* ranking than
    // computing none of them — otherwise the feature filter is a no-op.
    expect(wfreqOnly.map(([keyword]) => keyword)).not.toEqual(noFeatures.map(([keyword]) => keyword));
  });

  it("features filter is deterministic across repeated runs", () => {
    const first = extractKeywords(text, { language: "en", n: 3, top: 10, features: ["wfreq", "wcase"] });
    const second = extractKeywords(text, { language: "en", n: 3, top: 10, features: ["wfreq", "wcase"] });
    expect(second).toEqual(first);
  });

  it("features=null applies KPF tf scaling on multi-word candidates with repeated phrases", () => {
    // The default features=null path computes all single-word features AND
    // includes "KPF" for the multi-word path. Two runs on text where a phrase
    // repeats N times must score the repeated phrase strictly better (lower)
    // than the same text with a single repetition — that proves the
    // tfUsed=this.tf branch is being exercised.
    const repetitiveText = "data science workflow data science workflow data science workflow.";
    const singleText = "data science workflow.";

    const repeated = extractKeywords(repetitiveText, { language: "en", n: 3, top: 5 });
    const single = extractKeywords(singleText, { language: "en", n: 3, top: 5 });

    const repeatedPhrase = repeated.find(([keyword]) => keyword === "data science workflow");
    const singlePhrase = single.find(([keyword]) => keyword === "data science workflow");
    expect(repeatedPhrase).toBeDefined();
    expect(singlePhrase).toBeDefined();
    // With KPF on, the repeated phrase divides by its higher tf and ranks
    // strictly better (lower H) than the single occurrence.
    expect(repeatedPhrase![1]).toBeLessThan(singlePhrase![1]);
  });
});
