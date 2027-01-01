import { describe, expect, it } from "vitest";

import { createSimilarityCache, KeywordExtractor, type KeywordResult } from "../src/index.js";

describe("KeywordExtractor hook boundaries", () => {
  it("normalizes explicit stopwords without consulting the provider", () => {
    const extractor = new KeywordExtractor({
      language: "en",
      stopwords: ["Alpha", "BETA"],
      stopwordProvider: {
        load() {
          throw new Error("provider should not be called when explicit stopwords are supplied");
        },
      },
    });

    expect(extractor.stopwordSet).toEqual(new Set(["alpha", "beta"]));
  });

  it("routes instance similarity methods through an isolated cache", () => {
    const cache = createSimilarityCache();
    cache.distance.set("left\0right", 5);
    cache.sequence.set("left\0right", 0.25);
    cache.jaro.set("left\0right", 0.75);
    const extractor = new KeywordExtractor({ similarityCache: cache });

    expect(extractor.levs("left", "right")).toBeCloseTo(0, 12);
    expect(extractor.seqm("left", "right")).toBe(0.25);
    expect(extractor.jaro("left", "right")).toBe(0.75);
  });

  it("tracks complete phrases once per sentence while counting every occurrence", () => {
    const extractor = new KeywordExtractor({ n: 2, top: 20 });
    const result = extractor.extractKeywordDetails("Data science, data science. Data engineering. Open science. Data science.");

    expect(result.find((entry) => entry.normalizedKeyword === "data science")).toMatchObject({
      occurrences: 3,
      sentenceIds: [0, 3],
    });
  });

  it("keeps sentence IDs separate for surface forms sharing a term score", () => {
    const extractor = new KeywordExtractor({ n: 1, dedupLim: 1 });
    const result = extractor.extractKeywordDetails("Platform. Platforms.");

    expect(result.find((entry) => entry.normalizedKeyword === "platform")?.sentenceIds).toEqual([0]);
    expect(result.find((entry) => entry.normalizedKeyword === "platforms")?.sentenceIds).toEqual([1]);
  });

  it("passes phrase locations through the filter and scorer before truncation", () => {
    const extractor = new KeywordExtractor({
      n: 2,
      top: 1,
      candidateFilter: (candidate) => candidate.sentenceIds.length === 1,
      keywordScorer(candidates) {
        expect(candidates.length).toBeGreaterThan(1);
        return candidates.filter((entry) => entry.normalizedKeyword === "data science");
      },
    });

    const result = extractor.extractKeywordDetails("Data science. Data engineering. Open science.");
    expect(result).toMatchObject([{ normalizedKeyword: "data science", sentenceIds: [0], occurrences: 1 }]);
  });

  it("rejects a non-finite reranking score before it can serialize as null", () => {
    const extractor = new KeywordExtractor({
      keywordScorer: (items) => items.map((item, i) => i === 1 ? { ...item, score: NaN } : item),
    });
    expect(() => extractor.extractKeywords("alpha beta")).toThrow(/keywordScorer.*finite/);
  });

  it("uses object-form keyword scorers", () => {
    const extractor = new KeywordExtractor({
      language: "en",
      n: 1,
      top: 3,
      dedupLim: 1,
      keywordScorer: {
        score(candidates: KeywordResult[]) {
          return candidates.slice().reverse();
        },
      },
    });

    expect(extractor.extractKeywordDetails("alpha beta gamma").map((item) => item.keyword)).toEqual(["beta", "gamma", "alpha"]);
  });

  it("uses object-form dedup strategies", () => {
    const extractor = new KeywordExtractor({
      language: "en",
      n: 1,
      top: 3,
      dedupLim: 0.5,
      dedupStrategy: {
        compare(left: string, right: string) {
          return left[0] === right[0] ? 1 : 0;
        },
      },
    });

    const keywords = extractor.extractKeywordDetails("alpha atom beta gamma").map((item) => item.normalizedKeyword);
    expect(keywords.filter((keyword) => keyword.startsWith("a"))).toHaveLength(1);
  });

  it("uses the jaro dedup dispatcher during extraction", () => {
    // "alpha" vs "alhpa": 5 matches, one transposition, so
    // Jaro = (5/5 + 5/5 + 4/5) / 3 = 0.933 > 0.8, while Levenshtein
    // similarity is 1 - 2/5 = 0.6. Only the jaro dispatcher drops "alhpa".
    const text = "alpha alpha alhpa beta";
    const keywords = (dedupFunc: string) =>
      new KeywordExtractor({ language: "en", n: 1, top: 3, dedupFunc, dedupLim: 0.8 })
        .extractKeywordDetails(text)
        .map((item) => item.normalizedKeyword);

    expect(keywords("jaro")).toEqual(["beta", "alpha"]);
    expect(keywords("levs")).toEqual(["beta", "alpha", "alhpa"]);
  });
});
