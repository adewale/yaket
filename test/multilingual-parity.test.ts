import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { benchmarkPython } from "../scripts/python-yake.js";
import { extractKeywords, supportedLanguages } from "../src/index.js";
import { datasetRegressionCases } from "./fixtures/dataset-regressions.js";
import { compareRankings, multilingualCases } from "./fixtures/multilingual.js";
import { hasPythonReference } from "./helpers/python-reference.js";

describe.skipIf(!hasPythonReference)("live multilingual parity", () => {
  it("matches dataset excerpts with exact score ties and space-joined punctuation", () => {
    const upstream = benchmarkPython(datasetRegressionCases);
    for (const [index, fixture] of datasetRegressionCases.entries()) {
      const reference = upstream[index]!.keywords;
      const actual = extractKeywords(fixture.text, { language: fixture.language, n: 3, top: fixture.top });
      expect(reference.map(([keyword]) => keyword), fixture.name).toEqual(fixture.expected);
      expect(actual.map(([keyword]) => keyword), fixture.name).toEqual(fixture.expected);
      for (const [rank, [keyword, score]] of actual.entries()) {
        expect(Math.abs(score - reference[rank]![1]), `${fixture.name}: ${keyword}`).toBeLessThanOrEqual(1e-12);
      }
    }
  });

  it("matches every returned keyword, position, and score with default options", () => {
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
      expect(reference, name).toHaveLength(top);
      expect(actual, name).toHaveLength(reference.length);
      const { shared, sameRank } = compareRankings(actual.map(([keyword]) => keyword), pythonKeywords);
      expect(shared, name).toBe(top);
      expect(sameRank, name).toBe(top);
      matchedPositions += sameRank;
      sharedKeywords += shared;

      for (const [rank, [keyword, score]] of actual.entries()) {
        expect(Math.abs(score - reference[rank]![1]), `${name}: ${keyword}`).toBeLessThanOrEqual(1e-12);
      }
    }
    const total = multilingualCases.reduce((sum, fixture) => sum + fixture.top, 0);
    expect(sharedKeywords).toBe(total);
    expect(matchedPositions).toBe(total);
  });
});

describe("frozen multilingual and dataset excerpt parity", () => {
  it.each([...multilingualCases, ...datasetRegressionCases])("matches all pinned ranks and available scores: $name", (fixture) => {
    const { name, language, text, top, expected, expectedScores } = fixture;
    const actual = extractKeywords(text, { language, n: 3, top });
    expect(actual.map(([keyword]) => keyword), name).toEqual(expected);
    if (expectedScores != null) {
      expect(expectedScores, name).toHaveLength(actual.length);
      for (const [rank, [keyword, score]] of actual.entries()) {
        expect(Math.abs(score - expectedScores[rank]!), `${name}: ${keyword}`).toBeLessThanOrEqual(1e-12);
      }
    }
  });
});

describe("multilingual property invariants", () => {
  const sampleLanguages = ["en", "de", "es", "fr", "it", "pt", "nl", "pl", "ru", "tr", "fi", "sv", "ar", "el"]
    .filter((language) => supportedLanguages.includes(language));

  it("never throws on arbitrary unicode strings across bundled languages", async () => {
    await fc.assert(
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

  it("returns the exact pinned prefix for arbitrary document and top combinations", async () => {
    await fc.assert(fc.property(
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

  it("keeps the generated content words and removes only the supplied stopword", async () => {
    const words = ["analyse", "science", "città", "машина", "εργασία", "数据分析", "المعلومات", "índice"];
    await fc.assert(fc.property(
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
