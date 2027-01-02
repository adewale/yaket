import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

import { clearSimilarityCaches, createSimilarityCache, extractKeywords, getSimilarityCacheStats, jaroSimilarity, Levenshtein, sequenceSimilarity } from "../src/index.js";

describe("similarity cache diagnostics", () => {
  it("evicts the least recently used pair after hits, including zero scores", () => {
    const cache = createSimilarityCache({ maxSize: 2 });
    for (const key of ["a", "b", "a", "c"]) {
      sequenceSimilarity(key, "z", cache);
      jaroSimilarity(key, "z", cache);
      Levenshtein.distance(key, "z", cache);
      Levenshtein.ratio(key, "z", cache);
    }
    for (const map of [cache.sequence, cache.jaro, cache.distance, cache.ratio]) {
      expect([...map.keys()]).toEqual(["a\0z", "c\0z"]);
    }
  });

  it("retains the most recently accessed distinct pairs across reversed hits and clears", async () => {
    await fc.assert(fc.property(fc.integer({ min: 1, max: 3 }), fc.array(fc.constantFrom("a", "b", "c", "d", "clear")), (maxSize, calls) => {
      const cache = createSimilarityCache({ maxSize });
      const history: string[] = [];
      for (const key of calls) {
        if (key === "clear") {
          cache.clear();
          history.length = 0;
        } else {
          if (history.length % 2) sequenceSimilarity(key, "z", cache);
          else sequenceSimilarity("z", key, cache);
          history.push(key + "\0z");
        }
        const newest = [...new Set([...history].reverse())].slice(0, maxSize);
        expect([...cache.sequence.keys()]).toEqual(newest.reverse());
      }
    }));
  });

  it("validates isolated cache size options", () => {
    expect(() => createSimilarityCache({ maxSize: 0 })).toThrow(/positive integer/);
    expect(() => createSimilarityCache({ maxSize: 1.5 })).toThrow(/positive integer/);
    expect(createSimilarityCache({ maxSize: 1 }).maxSize).toBe(1);
    expect(createSimilarityCache().maxSize).toBe(20_000);
  });

  it("uses existing cache entries before recomputing similarities", () => {
    const cache = createSimilarityCache();
    cache.ratio.set("left\0right", 0.123);
    cache.distance.set("left\0right", 123);
    cache.sequence.set("left\0right", 0.456);
    cache.jaro.set("left\0right", 0.789);

    expect(Levenshtein.ratio("left", "right", cache)).toBe(0.123);
    expect(Levenshtein.distance("left", "right", cache)).toBe(123);
    expect(sequenceSimilarity("left", "right", cache)).toBe(0.456);
    expect(jaroSimilarity("left", "right", cache)).toBe(0.789);
  });

  it("canonicalizes reversed cache keys", () => {
    const cache = createSimilarityCache();
    cache.distance.set("a\0b", 7);
    expect(Levenshtein.distance("b", "a", cache)).toBe(7);
  });

  it("reports and clears cache usage", () => {
    clearSimilarityCaches();
    expect(getSimilarityCacheStats()).toEqual({ distance: 0, ratio: 0, sequence: 0, jaro: 0 });

    sequenceSimilarity("machine learning", "machine learning");
    const stats = getSimilarityCacheStats();
    expect(stats.sequence).toBeGreaterThan(0);

    clearSimilarityCaches();
    expect(getSimilarityCacheStats()).toEqual({ distance: 0, ratio: 0, sequence: 0, jaro: 0 });
  });

  it("stays bounded under many unique similarities", () => {
    clearSimilarityCaches();

    for (let index = 0; index < 22_500; index += 1) {
      sequenceSimilarity(`candidate-${index}`, `other-${index}`);
    }

    expect(getSimilarityCacheStats().sequence).toBeLessThanOrEqual(20_000);
  });

  it("keeps Levenshtein distance and ratio caches bounded too", () => {
    // An isolated small cache exercises the same eviction path as the
    // 20,000-entry module cache without 45,000 Levenshtein computations,
    // which exceeded the 5s test timeout under Stryker's instrumentation.
    const cache = createSimilarityCache({ maxSize: 100 });

    for (let index = 0; index < 150; index += 1) {
      Levenshtein.distance(`distance-${index}`, `other-${index}`, cache);
      Levenshtein.ratio(`ratio-${index}`, `other-${index}`, cache);
    }

    expect(cache.distance.size).toBeGreaterThan(0);
    expect(cache.distance.size).toBeLessThanOrEqual(100);
    expect(cache.ratio.size).toBeGreaterThan(0);
    expect(cache.ratio.size).toBeLessThanOrEqual(100);
  });

  it("matches canonical Jaro examples", () => {
    expect(jaroSimilarity("MARTHA", "MARHTA")).toBeCloseTo(0.9444444444, 10);
    expect(jaroSimilarity("DIXON", "DICKSONX")).toBeCloseTo(0.7666666667, 10);
    expect(jaroSimilarity("JELLYFISH", "SMELLYFISH")).toBeCloseTo(0.8962962963, 10);
    expect(jaroSimilarity("abc", "xyz")).toBe(0);
    expect(jaroSimilarity("", "abc")).toBe(0);
    expect(jaroSimilarity("abc", "")).toBe(0);
    expect(jaroSimilarity("", "")).toBe(1);
    expect(jaroSimilarity("ab", "ac")).toBeCloseTo(2 / 3, 12);
    expect(jaroSimilarity("CRATE", "TRACE")).toBeCloseTo(0.733333333333, 10);
  });

  it("pins sequence prefilter and scoring branch behavior", () => {
    expect(sequenceSimilarity("abc", "abc")).toBe(1);
    expect(sequenceSimilarity("abc", "def")).toBe(0);
    expect(sequenceSimilarity("abc", "abx")).toBeCloseTo(0.5, 12);
    expect(sequenceSimilarity("abc", "abcd")).toBe(0);
    expect(sequenceSimilarity("abcd", "abxd")).toBeCloseTo(0.6, 12);
    expect(sequenceSimilarity("abcde", "abxde")).toBeCloseTo(0.43333333333333335, 12);
    expect(sequenceSimilarity("alpha beta", "alpha gamma")).toBeCloseTo(0.5265734265734265, 12);
    expect(sequenceSimilarity("alpha beta", "alpha beta gamma")).toBeCloseTo(2 / 3, 12);
    expect(sequenceSimilarity("alpha beta", "alpha")).toBeCloseTo(0.5, 12);
    expect(sequenceSimilarity("alpha", "alpha beta")).toBeCloseTo(0.5, 12);
    expect(sequenceSimilarity("machine learning", "deep learning")).toBe(0);
    expect(sequenceSimilarity("foo  bar", "foo bar")).toBe(1);
    expect(sequenceSimilarity("foo   bar", "foo bar")).toBe(0);
    expect(sequenceSimilarity("ab123456z", "abcdefghz")).toBeCloseTo(0.34, 12);
    expect(sequenceSimilarity("ab123456789z", "ababcdefghiz")).toBe(0);
  });

  it("uses unambiguous cache keys for adjacent string pairs", () => {
    const cache = createSimilarityCache();
    expect(Levenshtein.distance("ab", "cd", cache)).toBe(2);
    expect(Levenshtein.distance("abc", "d", cache)).toBe(3);
    expect(cache.stats().distance).toBe(2);
  });

  it("keeps pairs containing the cache separator distinct in either order", () => {
    const cache = createSimilarityCache();
    for (const compare of [Levenshtein.distance, Levenshtein.ratio, sequenceSimilarity, jaroSimilarity]) {
      compare("a", "b\0bc", cache);
      const expected = compare("a\0b", "bc", createSimilarityCache());
      expect(compare("a\0b", "bc", cache)).toBe(expected);
      expect(compare("bc", "a\0b", cache)).toBe(expected);
    }
    expect(cache.stats()).toEqual({ distance: 2, ratio: 2, sequence: 2, jaro: 2 });
  });

  it("remains deterministic regardless of cache warmness", () => {
    const text = "Google is acquiring data science community Kaggle. Sources tell us that Google is acquiring Kaggle, a platform that hosts data science and machine learning competitions.";

    clearSimilarityCaches();
    const cold = extractKeywords(text, { language: "en", n: 3, top: 10, dedupFunc: "seqm" });

    for (let index = 0; index < 5_000; index += 1) {
      sequenceSimilarity(`warm-${index}`, `other-${index}`);
    }

    const warm = extractKeywords(text, { language: "en", n: 3, top: 10, dedupFunc: "seqm" });
    expect(warm).toEqual(cold);
  });

  it("preserves levs-based extraction after evicting every original distance", () => {
    const text = "machine learning machine learning deep learning";
    const cache = createSimilarityCache({ maxSize: 16 });
    const options = { language: "en", n: 2, top: 5, dedupFunc: "levs", dedupLim: 0.9, similarityCache: cache };
    const cold = extractKeywords(text, options);
    const originalKeys = [...cache.distance.keys()];
    expect(originalKeys.length).toBeGreaterThan(0);

    for (let index = 0; index < cache.maxSize; index += 1) {
      Levenshtein.distance(`a${index}`, "b", cache);
    }
    expect(cache.distance.size).toBe(cache.maxSize);
    expect(originalKeys.every((key) => !cache.distance.has(key))).toBe(true);

    expect(extractKeywords(text, options)).toEqual(cold);
    expect([...cache.distance.keys()]).toEqual(expect.arrayContaining(originalKeys));
  });

  it("evicts through one cursor instead of rescanning deleted entries", () => {
    const cache = createSimilarityCache({ maxSize: 10 });
    const keys = vi.spyOn(cache.sequence, "keys");
    for (let index = 0; index < 1_000; index += 1) {
      sequenceSimilarity(`a${index}`, "z", cache);
    }
    expect(cache.sequence.size).toBe(10);
    expect(keys).toHaveBeenCalledTimes(1);
  });
});
