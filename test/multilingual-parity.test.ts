import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { benchmarkPython } from "../scripts/python-yake.js";
import { extractKeywords, getStopwordText, supportedLanguages } from "../src/index.js";
import { compareRankings, multilingualCases } from "./fixtures/multilingual.js";
import { hasPythonReference } from "./helpers/python-reference.js";

describe.skipIf(!hasPythonReference)("live multilingual parity", () => {
  it("matches every returned keyword, position, and score with identical stopword rules", () => {
    const upstream = benchmarkPython(multilingualCases);
    let matchedPositions = 0;
    let sharedKeywords = 0;
    for (const [index, fixture] of multilingualCases.entries()) {
      const { language, name, text, top, expected } = fixture;
      const reference = upstream[index]!.keywords;
      const pythonKeywords = reference.map(([keyword]) => keyword);
      expect(pythonKeywords, name).toEqual(expected);

      const options = { language, n: 3, top };
      const actual = extractKeywords(text, options);
      const { shared, sameRank } = compareRankings(actual.map(([keyword]) => keyword), pythonKeywords);
      expect(shared, name).toBe(top);
      expect(sameRank, name).toBe(top);
      matchedPositions += sameRank;
      sharedKeywords += shared;

      // Python preserves the space in the Italian stopword "città ". Yaket trims
      // it, changing frequency statistics in this document but none of the ranks.
      // Compare scores under the same stopword policy while testing default ranks above.
      const scored = name === "it-capital-city"
        ? extractKeywords(text, { ...options, stopwords: getStopwordText(language).split("\n") })
        : actual;
      expect(scored.map(([keyword]) => keyword), name).toEqual(pythonKeywords);
      for (const [rank, [keyword, score]] of scored.entries()) {
        expect(Math.abs(score - reference[rank]![1]), `${name}: ${keyword}`).toBeLessThanOrEqual(1e-12);
      }
    }
    expect(sharedKeywords).toBeGreaterThanOrEqual(350);
    expect(matchedPositions).toBeGreaterThanOrEqual(350);
  });
});

describe("multilingual property invariants", () => {
  const sampleLanguages = ["en", "de", "es", "fr", "it", "pt", "nl", "pl", "ru", "tr", "fi", "sv", "ar", "el"]
    .filter((language) => supportedLanguages.includes(language));

  it("never throws on arbitrary unicode strings across bundled languages", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...sampleLanguages),
        fc.string({ unit: "grapheme", minLength: 0, maxLength: 200 }),
        (language, text) => {
          extractKeywords(text, { language, n: 3, top: 5 });
        },
      ),
      { numRuns: 80 },
    );
  });

  it("returns the exact pinned prefix for arbitrary document and top combinations", () => {
    fc.assert(fc.property(
      fc.constantFrom(...multilingualCases),
      fc.integer({ min: 1, max: 10 }),
      ({ language, text, expected }, top) => {
        const options = { language, n: 3, top };
        const first = extractKeywords(text, options);
        expect(first.map(([k]) => k)).toEqual(expected.slice(0, top));
        expect(extractKeywords(text, options)).toEqual(first);
      },
    ));
  });

  it("keeps the generated content words and removes only the supplied stopword", () => {
    const words = ["analyse", "science", "città", "машина", "εργασία", "数据分析", "المعلومات", "índice"];
    fc.assert(fc.property(
      fc.constantFrom(...sampleLanguages),
      fc.shuffledSubarray(words, { minLength: 3 }),
      fc.integer({ min: 1, max: 4 }),
      (language, [stop, ...content], repeats) => {
        const text = [stop!, ...content, ...Array<string>(repeats).fill(content[0]!)].join(" ");
        const actual = extractKeywords(text, { language, stopwords: [stop!], top: words.length, n: 1, dedupLim: 1 });
        expect(actual.map(([k]) => k).sort()).toEqual([...content].sort());
      },
    ));
  });
});
