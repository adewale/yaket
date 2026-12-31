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

  it("returns deterministic results across repeated runs for the same language input", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...sampleLanguages),
        fc.string({ unit: "grapheme", minLength: 8, maxLength: 200 }),
        (language, text) => {
          const first = extractKeywords(text, { language, n: 3, top: 10 });
          const second = extractKeywords(text, { language, n: 3, top: 10 });
          expect(second).toEqual(first);
        },
      ),
      { numRuns: 60 },
    );
  });

  it("respects the top option as a hard upper bound across languages", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...sampleLanguages),
        fc.string({ unit: "grapheme", minLength: 8, maxLength: 200 }),
        fc.integer({ min: 1, max: 8 }),
        (language, text, top) => {
          const result = extractKeywords(text, { language, n: 3, top });
          expect(result.length).toBeLessThanOrEqual(top);
        },
      ),
      { numRuns: 60 },
    );
  });
});
