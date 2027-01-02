import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { extractKeywordDetails, extractYakeKeywords, type KeywordResult } from "../src/index.js";

// Real, repeated words exercise aggregation, unlike unconstrained short strings
// which often produce no candidates. The generator itself supplies the oracle.
const word = fc.constantFrom("data", "Data", "model", "models", "science", "Café", "машина", "系统数据", "alpha", "beta");
const sentences = fc.array(fc.array(word, { minLength: 3, maxLength: 9 }), { minLength: 2, maxLength: 5 });
const textOf = (parts: string[][]) => parts.map((sentence) => sentence.join(" ")).join(". ");

function occurrences(parts: string[][], n: number) {
  const expected = new Map<string, Omit<KeywordResult, "score" | "normalizedKeyword">>();
  for (const [id, sentence] of parts.entries()) {
    for (let start = 0; start < sentence.length; start++) {
      for (let size = 1; size <= n && start + size <= sentence.length; size++) {
        const keyword = sentence.slice(start, start + size).join(" ");
        const key = keyword.toLowerCase();
        const item = expected.get(key) ?? { keyword, ngramSize: size, occurrences: 0, sentenceIds: [] as number[] };
        item.occurrences++;
        if (!item.sentenceIds.includes(id)) item.sentenceIds.push(id);
        expected.set(key, item);
      }
    }
  }
  return expected;
}

describe("property-based invariants", () => {
  it("recovers every full n-gram, its first surface form, frequency and precise sentence locations", async () => {
    await fc.assert(fc.property(sentences, fc.integer({ min: 1, max: 5 }), fc.boolean(), (parts, n, improvements) => {
      const expected = occurrences(parts, n);
      const details = extractKeywordDetails(textOf(parts), { n, top: expected.size + 1, dedupLim: 1, stopwords: [], improvements });
      expect(details).toHaveLength(expected.size);
      for (const { normalizedKeyword, score, ...metadata } of details) {
        const item = expected.get(normalizedKeyword)!;
        // Like Python, the default returns lowercase keywords when deduplication is off.
        expect(metadata).toEqual(improvements ? item : { ...item, keyword: normalizedKeyword });
        expected.delete(normalizedKeyword);
        expect(Number.isFinite(score) && score > 0).toBe(true);
      }
      expect(expected.size).toBe(0);
    }));
  });

  // Within a family, only the third letter changes. Three of five distinct
  // letters overlap, one edit suffices and three matches stay in order.
  // The two families have disjoint alphabets, so cross-family scores are zero.
  it.each([
    { dedupFunc: "seqm", score: 3 / 5 },
    { dedupFunc: "levs", score: 3 / 4 },
    { dedupFunc: "jaro", score: 5 / 6 },
  ])("keeps exact $dedupFunc ties and drops lower-ranked variants just below the boundary", async ({ dedupFunc, score }) => {
    const words = ["bake", "base", "fold", "fond", "ford"];
    await fc.assert(fc.property(
      fc.shuffledSubarray(words, { minLength: words.length }), fc.array(fc.constantFrom(...words)),
      (order, repeats) => {
        const text = [...order, ...repeats].join(" ");
        const extract = (dedupLim: number) => extractKeywordDetails(text, { n: 1, stopwords: [], dedupFunc, dedupLim });
        const ranked = extract(1);
        expect(ranked).toHaveLength(words.length);
        const winners = ranked.filter(({ keyword }, i) => ranked.findIndex((item) => item.keyword[0] === keyword[0]) === i);
        expect(extract(score)).toEqual(ranked);
        expect(extract(score - Number.EPSILON)).toEqual(winners);
        expect(extract(0)).toEqual(winners);
      },
    ), { numRuns: 30 });
  });

  it("returns the greedy survivors in rank order, with a strict threshold and top applied last", async () => {
    // Generate stable scores for ordered pairs, including ties and asymmetric
    // comparisons. Eliminate each winner's neighbours from the remaining list.
    const scores = fc.constantFrom(0, 0.5, 0.9, 1);
    await fc.assert(fc.property(
      sentences, fc.integer({ min: 1, max: 12 }),
      fc.func<[string, string], number>(scores), scores,
      (parts, top, dedupStrategy, dedupLim) => {
        const text = textOf([["model", "models", "modern"], ...parts]);
        const raw = extractKeywordDetails(text, { stopwords: [], dedupLim: 1, top: 200, improvements: true });
        expect(raw.length).toBeGreaterThan(2);
        expect(new Set(raw.map((item) => item.normalizedKeyword)).size).toBe(raw.length);
        for (let i = 1; i < raw.length; i++) expect(raw[i]!.score).toBeGreaterThanOrEqual(raw[i - 1]!.score);

        const expected: KeywordResult[] = [];
        let remaining = raw;
        while (remaining.length > 0 && expected.length < top) {
          const winner = remaining[0]!;
          expected.push(winner);
          remaining = remaining.slice(1).filter((item) =>
            dedupStrategy(item.normalizedKeyword, winner.normalizedKeyword) <= dedupLim);
        }
        const result = extractKeywordDetails(text, { dedupStrategy, dedupLim, stopwords: [], top, improvements: true });
        expect(result).toEqual(expected);
      },
    ));
  });

  it("keeps Bobbin keywords bounded, deterministic, sorted and unique on nonempty documents", async () => {
    await fc.assert(fc.property(sentences, fc.integer({ min: 1, max: 10 }), fc.integer({ min: 1, max: 4 }),
      (parts, top, n) => {
        const text = textOf(parts);
        const result = extractYakeKeywords(text, top, n);
        expect(extractYakeKeywords(text, top, n)).toEqual(result);
        expect(result.length).toBeGreaterThan(0);
        expect(result.length).toBeLessThanOrEqual(top);
        expect(new Set(result.map((item) => item.keyword)).size).toBe(result.length);
        for (const [i, { keyword, score }] of result.entries()) {
          expect(keyword).toBe(keyword.trim().toLowerCase());
          expect(keyword.split(" ").length).toBeLessThanOrEqual(n);
          expect(score).toBeGreaterThanOrEqual(result[i - 1]?.score ?? 0);
        }
      }));
  });

  const fragment = fc.constantFrom("hello world", "emoji 🙂 🚀 ✨", "你好世界 再见世界", "مرحبا بالعالم",
    "naive facade co operate", 'quoted "text" and ellipsis...', "line one\nline two");
  const paragraphs = (minLength: number, maxLength: number) =>
    fc.array(fragment, { minLength, maxLength }).map((parts) => parts.join(" "));

  // Give each input family its own budget, including genuinely long documents.
  it.each([
    { name: "arbitrary Unicode", text: fc.string({ unit: "binary", maxLength: 500 }), numRuns: 40 },
    { name: "mixed scripts", text: paragraphs(10, 59), numRuns: 20 },
    { name: "long mixed scripts", text: paragraphs(60, 120), numRuns: 20 },
  ])("stays deterministic and finite on $name", async ({ text, numRuns }) => {
    await fc.assert(fc.property(text, (input) => {
      const details = extractKeywordDetails(input);
      expect(extractKeywordDetails(input)).toEqual(details);
      for (const item of details) {
        expect(item.keyword).toBe(item.keyword.trim());
        expect(item.keyword.length).toBeGreaterThan(0);
        expect(Number.isFinite(item.score)).toBe(true);
        expect(item.score).toBeGreaterThan(0);
      }
    }), { numRuns });
  });
});
