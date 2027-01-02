import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { ComposedWord, DataCore, extractKeywordDetails } from "../src/index.js";

describe("candidate construction", () => {
  it.each(["doe does", "does doe"])("keeps the stopword separate from its stem in %s", (input) => {
    const results = extractKeywordDetails(input, { n: 1, improvements: true });
    expect(results.map(({ keyword }) => keyword)).toEqual(["doe"]);
    expect(results[0]?.occurrences).toBe(1);
  });

  it("keeps explicit stopwords out of content statistics regardless of input order", async () => {
    await fc.assert(fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 30 }), (flags) => {
      const input = flags.map((stopword) => stopword ? "cats" : "cat").join(" ");
      const core = new DataCore(input, new Set(["cats"]), { n: 1, improvements: true });
      const stops = flags.filter(Boolean).length;
      expect(core.getTerm("cat", false).tf).toBe(flags.length - stops);
      expect(core.getTerm("cats", false).tf).toBe(stops);
      expect(core.getTerm("cat", false).stopword).toBe(false);
      expect(core.getTerm("cats", false).stopword).toBe(true);
    }));
    const ordinary = new DataCore("cat cats", new Set());
    expect(ordinary.getTerm("cat").tf).toBe(2);
  });

  it("processes sentence counts above the engine function argument limit", () => {
    const core = new DataCore("unused", new Set(), {
      textProcessor: {
        splitSentences: () => Array<string>(150_000).fill("."),
        tokenizeWords: (text) => [text],
      },
    });
    expect(core.numberOfSentences).toBe(150_000);
    expect(core.numberOfWords).toBe(0);
  });

  it("counts Unicode code points when classifying short terms", () => {
    const core = new DataCore("alpha 🙂🙂 🙂🙂🙂", new Set());

    expect(core.terms.get("🙂🙂")?.stopword).toBe(true);
    expect(core.terms.get("🙂🙂🙂")?.stopword).toBe(false);
  });

  it("does not represent missing document terms as an empty sentinel candidate", () => {
    const core = new DataCore("alpha beta", new Set());

    expect(core.tryBuildCandidate("gamma")).toBeNull();
    expect(() => core.buildCandidate("gamma")).toThrow(/no terms/);
  });

  it("builds valid candidates only when at least one term exists in the document", () => {
    const core = new DataCore("alpha beta", new Set());
    const candidate = core.buildCandidate("alpha gamma");

    expect(candidate.kw).toBe("alpha gamma");
    expect(candidate.uniqueKw).toBe("alpha gamma");
    expect(candidate.terms.map((term) => term.uniqueTerm)).toEqual(["alpha"]);
  });

  it("rejects direct empty ComposedWord construction", () => {
    expect(() => new ComposedWord([])).toThrow(/at least one/);
  });

  it("preserves candidate insertion order for sliding n-grams", () => {
    const core = new DataCore("alpha beta gamma", new Set(), { n: 3, windowSize: 1 });

    expect([...core.candidates.keys()]).toEqual([
      "alpha",
      "beta",
      "alpha beta",
      "gamma",
      "beta gamma",
      "alpha beta gamma",
    ]);
  });
});
