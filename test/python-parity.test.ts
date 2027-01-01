import { describe, expect, it } from "vitest";

import { benchmarkPython } from "../scripts/python-yake.js";
import { KeywordExtractor } from "../src/index.js";
import { referenceCases } from "./fixtures/reference.js";
import { hasPythonReference } from "./helpers/python-reference.js";

describe.skipIf(!hasPythonReference)("python parity", () => {
  it("matches upstream YAKE on frozen samples", () => {
    const samples = referenceCases.map(({ text, options }) => ({ text, top: 20, ...options }));
    const results = benchmarkPython(samples);
    expect(results).toHaveLength(samples.length);
    for (const [i, fixture] of referenceCases.entries()) {
      const actual = new KeywordExtractor(fixture.options).extractKeywords(fixture.text);
      const { keywords, durationMs } = results[i]!;
      expect(durationMs).toBeGreaterThanOrEqual(0);
      expect(keywords.length, fixture.name).toBeGreaterThan(0);
      expect(actual, fixture.name).toHaveLength(keywords.length);
      for (const [j, [keyword, score]] of keywords.entries()) {
        expect(actual[j]![0], fixture.name).toBe(keyword);
        expect(Math.abs(actual[j]![1] - score), fixture.name).toBeLessThanOrEqual(1e-12);
      }
    }
  });
});
