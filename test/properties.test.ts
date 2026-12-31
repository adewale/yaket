import fc from "fast-check";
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
  it("recovers every full n-gram, its first surface form, frequency and precise sentence locations", () => {
    fc.assert(fc.property(sentences, fc.integer({ min: 1, max: 5 }), (parts, n) => {
      const expected = occurrences(parts, n);
      const details = extractKeywordDetails(textOf(parts), { n, top: expected.size + 1, dedupLim: 1, stopwords: [] });
      expect(details).toHaveLength(expected.size);
      for (const { normalizedKeyword, score, ...metadata } of details) {
        expect(metadata).toEqual(expected.get(normalizedKeyword));
        expected.delete(normalizedKeyword);
        expect(Number.isFinite(score) && score > 0).toBe(true);
      }
      expect(expected.size).toBe(0);
    }));
  });

  it("returns exactly the requested prefix with and without deduplication", () => {
    fc.assert(fc.property(
      sentences, fc.integer({ min: 1, max: 12 }),
      fc.constantFrom("seqm", "jaro", "levs"), fc.constantFrom(0, 0.5, 0.9, 1),
      (parts, top, dedupFunc, dedupLim) => {
        const text = textOf(parts);
        const options = { dedupFunc, dedupLim, stopwords: [] };
        const full = extractKeywordDetails(text, { ...options, top: 200 });
        expect(full.length).toBeGreaterThan(0);
        const prefix = extractKeywordDetails(text, { ...options, top });
        expect(prefix).toEqual(full.slice(0, top));
        expect(new Set(full.map((item) => item.normalizedKeyword)).size).toBe(full.length);
        for (let i = 1; i < full.length; i++) expect(full[i]!.score).toBeGreaterThanOrEqual(full[i - 1]!.score);
      },
    ));
  });

  it("keeps Bobbin keywords bounded, deterministic, sorted and unique on nonempty documents", () => {
    fc.assert(fc.property(sentences, fc.integer({ min: 1, max: 10 }), fc.integer({ min: 1, max: 4 }),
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

  it("stays deterministic and finite on arbitrary Unicode, emoji, CJK and long inputs", () => {
    const text = fc.oneof(
      fc.string({ unit: "binary", maxLength: 500 }),
      fc.array(fc.constantFrom("hello world", "emoji 🙂 🚀 ✨", "你好世界 再见世界", "مرحبا بالعالم",
        "naive facade co operate", 'quoted "text" and ellipsis...', "line one\nline two"),
      { minLength: 10, maxLength: 120 }).map((parts) => parts.join(" ")),
    );
    fc.assert(fc.property(text, (input) => {
      const details = extractKeywordDetails(input);
      expect(extractKeywordDetails(input)).toEqual(details);
      for (const item of details) {
        expect(item.keyword).toBe(item.keyword.trim());
        expect(item.keyword.length).toBeGreaterThan(0);
        expect(Number.isFinite(item.score)).toBe(true);
        expect(item.score).toBeGreaterThan(0);
      }
    }), { numRuns: 80 });
  });
});
