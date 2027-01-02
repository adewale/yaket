import { describe, expect, it } from "vitest";

import { ComposedWord } from "../src/ComposedWord.js";
import { DirectedGraph } from "../src/graph.js";
import { KeywordExtractor, type YakeOptions } from "../src/KeywordExtractor.js";
import { SingleWord } from "../src/SingleWord.js";
import { createSimilarityCache, jaroSimilarity, Levenshtein, sequenceSimilarity } from "../src/index.js";
import type { KeywordResult } from "../src/strategies.js";

describe("mutation audit scoring and extractor contracts", () => {
  it("clears all four similarity caches and allows them to be repopulated", () => {
    const cache = createSimilarityCache({ maxSize: 2 });
    const compare = () => [
      Levenshtein.distance("alpha", "alpHa", cache),
      Levenshtein.ratio("alpha", "alpHa", cache),
      sequenceSimilarity("alpha", "alpHa", cache),
      jaroSimilarity("alpha", "alpHa", cache),
    ];
    const scores = compare();
    expect(scores.every(Number.isFinite)).toBe(true);
    expect(cache.stats()).toEqual({ distance: 1, ratio: 1, sequence: 1, jaro: 1 });
    cache.clear();
    expect(cache.stats()).toEqual({ distance: 0, ratio: 0, sequence: 0, jaro: 0 });
    expect(compare()).toEqual(scores);
    expect(cache.stats()).toEqual({ distance: 1, ratio: 1, sequence: 1, jaro: 1 });
  });

  it("uses the first-sentence position fallback for a term without occurrences", () => {
    const term = new SingleWord("alpha", 0, new DirectedGraph());
    term.updateH({ maxTf: 1, avgTf: 1, stdTf: 0, numberOfSentences: 1 }, ["wpos"]);
    expect(term.wpos).toBe(Math.log(1.0986122886681098));
    expect(term.h).toBe(term.wpos);
  });

  it("keeps legacy stopword penalties unbounded unless explicitly requested", () => {
    const graph = new DirectedGraph();
    const words = ["alpha", "of", "the", "beta"].map((word, id) => new SingleWord(word, id, graph));
    for (const word of words) word.tf = 1;
    words[0]!.h = 0.2;
    words[3]!.h = 0.1;
    words[1]!.stopword = true;
    words[2]!.stopword = true;
    const candidate = new ComposedWord(words.map((word) => ["p", word.uniqueTerm, word]));
    candidate.tf = 1;
    // Two unit penalties deduct two from the sum but each doubles the product.
    expect(candidate.computeH()).toBeCloseTo(0.08 / -0.7, 14);
  });

  it("uses mean term frequency when updateH scores an unobserved virtual phrase", () => {
    const term = new SingleWord("alpha", 0, new DirectedGraph());
    term.h = 2;
    term.tf = 4;
    const candidate = new ComposedWord([["p", "alpha", term]]);
    candidate.updateH();
    expect(candidate.h).toBe(1 / 6);
  });

  it("maps positive division by zero to the finite legacy sentinel but rejects zero over zero", () => {
    const term = new SingleWord("alpha", 0, new DirectedGraph());
    term.h = 2;
    const candidate = new ComposedWord([["p", "alpha", term]]);
    expect(candidate.computeH(null, false)).toBe(Number.MAX_VALUE);
    term.h = 0;
    expect(() => candidate.computeH(null, false)).toThrow(/finite/);
    term.h = 2;
    const bounded = new ComposedWord([["p", "alpha", term]], true);
    expect(() => bounded.computeH(null, false)).toThrow(/finite/);
  });

  it("applies the Python casing-only divide-by-zero guard to mixed cased and uncased terms", () => {
    const options: YakeOptions = { n: 1, stopwords: [], dedupLim: 1, features: ["wcase"] };
    expect(new KeywordExtractor(options).extractKeywords("ALPHA beta")).toEqual([]);
    expect(new KeywordExtractor(options).extractKeywords("ALPHA BETA").map(([keyword]) => keyword))
      .toEqual(["alpha", "beta"]);
    const customized = new KeywordExtractor({ ...options, singleWordScorer: { score: () => 1 } });
    expect(customized.extractKeywords("ALPHA beta")).toEqual([["alpha", 0.5], ["beta", 0.5]]);
  });

  it("allows spread-only scoring without triggering the casing-only divide-by-zero guard", () => {
    const extractor = new KeywordExtractor({ n: 1, stopwords: [], dedupLim: 1, features: ["wspread"] });
    expect(extractor.extractKeywords("alpha beta")).toEqual([["alpha", 0.5], ["beta", 0.5]]);
  });

  it.each(["processor", "splitter"] as const)("preserves line boundaries for a custom %s", (kind) => {
    const split = (text: string) => text.split("\n");
    const options: YakeOptions = kind === "processor"
      ? { textProcessor: { splitSentences: split, tokenizeWords: (text) => text.trim().split(/\s+/) } }
      : { sentenceSplitter: { split } };
    const results = new KeywordExtractor({ ...options, n: 1, stopwords: [], dedupLim: 1 })
      .extractKeywordDetails("alpha\nBeta");
    expect(Object.fromEntries(results.map((result) => [result.normalizedKeyword, result.sentenceIds])))
      .toEqual({ alpha: [0], beta: [1] });
  });

  it("returns detached sentence IDs rather than exposing the scorer's candidate state", () => {
    const candidates = new Map<string, ComposedWord>();
    const extractor = new KeywordExtractor({
      n: 1,
      stopwords: [],
      multiWordScorer: { score(candidate) { candidates.set(candidate.uniqueKw, candidate); return 1; } },
    });
    const results = extractor.extractKeywordDetails("Alpha. Beta.");
    const alpha = results.find((result) => result.normalizedKeyword === "alpha")!;
    expect(alpha.sentenceIds).toEqual([0]);
    alpha.sentenceIds.push(42);
    expect(candidates.get("alpha")!.sentenceIds).toEqual([0]);
  });

  it("averages the two central distinct sentence IDs for an even position median", () => {
    const term = new SingleWord("alpha", 0, new DirectedGraph());
    for (const id of [10, 2, 6, 0]) term.addOccur("p", id, 0, id);
    // Repetition within one sentence must not weight the sentence median.
    term.addOccur("p", 10, 1, 11);
    term.updateH({ maxTf: 5, avgTf: 5, stdTf: 0, numberOfSentences: 11 }, ["wpos"]);

    // Sorted distinct positions [0, 2, 6, 10] have median 4, not 2 or 6.
    expect(term.wpos).toBeCloseTo(Math.log(Math.log(7)), 14);
    expect(term.h).toBe(term.wpos);
  });

  it("retains TextProcessor sentence splitting when only tokenization is overridden", () => {
    const extractor = new KeywordExtractor({
      n: 1,
      top: 10,
      dedupLim: 1,
      stopwords: [],
      textProcessor: {
        splitSentences: (text) => text.split("|"),
        tokenizeWords() {
          throw new Error("the granular tokenizer must override this half");
        },
      },
      tokenizer: { tokenize: (text) => text.split("~").map((token) => token.trim()) },
    });

    const results = extractor.extractKeywordDetails("alpha~beta|gamma~delta");
    expect(Object.fromEntries(results.map((result) => [result.normalizedKeyword, result.sentenceIds])))
      .toEqual({ alpha: [0], beta: [0], gamma: [1], delta: [1] });
    expect(results.map((result) => result.occurrences)).toEqual([1, 1, 1, 1]);
  });

  it("preserves the receiver of object-form reranking and similarity strategies", () => {
    const keywordScorer = {
      preferred: "gamma",
      score(candidates: KeywordResult[]) {
        return candidates.slice().sort((left, right) =>
          Number(right.normalizedKeyword === this.preferred) - Number(left.normalizedKeyword === this.preferred));
      },
    };
    const dedupStrategy = {
      similarity: 1,
      compare() { return this.similarity; },
    };
    const extractor = new KeywordExtractor({
      n: 1,
      top: 3,
      stopwords: [],
      keywordScorer,
      dedupStrategy,
      dedupLim: 0.5,
    });

    expect(extractor.extractKeywordDetails("alpha beta gamma").map((result) => result.normalizedKeyword))
      .toEqual(["gamma"]);
    dedupStrategy.similarity = 0;
    expect(extractor.extractKeywordDetails("alpha beta gamma").map((result) => result.normalizedKeyword))
      .toEqual(["gamma", "alpha", "beta"]);
  });
});
