import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DataCore, extractKeywords } from "../src/index.js";

describe("DataCore scoring lifecycle", () => {
  it.each(["initial", "cooccur", "raw", "raw then rescore"])("scores against the current graph after %s", (route) => {
    const core = new DataCore("alpha beta", new Set());
    const reference = new DataCore("alpha beta", new Set());
    if (route !== "initial") {
      core.buildSingleTermsFeatures();
      const alpha = core.getTerm("alpha");
      const beta = core.getTerm("beta");
      if (route === "cooccur") core.addCooccur(alpha, beta);
      else core.g.incrementEdge(alpha.id, beta.id);
      if (route === "raw then rescore") core.buildSingleTermsFeatures();
      reference.addCooccur(reference.getTerm("alpha"), reference.getTerm("beta"));
    }
    reference.buildSingleTermsFeatures();
    reference.buildMultTermsFeatures();
    core.buildMultTermsFeatures();
    expect(core.candidates.get("alpha beta")?.h).toBe(reference.candidates.get("alpha beta")?.h);
  });

  it("preserves explicitly selected term features on automatic refresh", () => {
    const core = new DataCore("alpha beta", new Set());
    core.buildSingleTermsFeatures(["wrel"]);
    core.addCooccur(core.getTerm("alpha"), core.getTerm("beta"));
    core.buildMultTermsFeatures(["KPF"]);
    expect(core.getTerm("alpha").h).toBe(1.5);
  });

  it.each(["single", "multi"])("publishes no partial scores when a %s scorer fails", (kind) => {
    let round = 1;
    const score = ({ kw, uniqueTerm }: { kw?: string; uniqueTerm?: string }) =>
      round === 2 && (kw ?? uniqueTerm) === "beta" ? NaN : round;
    const core = new DataCore("alpha beta", new Set(), kind === "single" ? { singleWordScorer: { score } } : { multiWordScorer: { score } });
    const run = () => kind === "single" ? core.buildSingleTermsFeatures() : core.buildMultTermsFeatures();
    const scores = () => kind === "single" ? [...core.terms.values()].map((t) => t.h) : [...core.candidates.values()].map((c) => c.h);
    run();
    round = 2;
    expect(run).toThrow(/finite/);
    expect(new Set(scores())).toEqual(new Set([1]));
    round = 3;
    run();
    expect(new Set(scores())).toEqual(new Set([3]));
  });

  it("aborts a scoring pass if a hook changes the graph", () => {
    const core = new DataCore("alpha beta", new Set(), {
      singleWordScorer: { score(term) {
        term.g.incrementEdge(0, 1);
        return 2;
      } },
    });
    expect(() => core.buildSingleTermsFeatures()).toThrow(/changed during scoring/);
    expect(core.getTerm("alpha").h).toBe(0);
  });

  it("rejects a reentrant scoring pass and releases its guard for retries", () => {
    let reenter = true;
    const core = new DataCore("alpha beta", new Set(), {
      singleWordScorer: {
        score() {
          if (reenter) core.buildMultTermsFeatures();
          return 3;
        },
      },
    });
    expect(() => core.buildSingleTermsFeatures()).toThrow(/rescore/);
    reenter = false;
    core.buildMultTermsFeatures();
    expect(core.getTerm("alpha").h).toBe(3);
  });

  it("allows hooks to delegate to updateH without publishing partial results", () => {
    const core = new DataCore("alpha beta", new Set(), {
      singleWordScorer: {
        score(term, context) {
          term.updateH(context);
          if (term.uniqueTerm === "beta") throw new Error("aborted");
          return term.h;
        },
      },
    });
    expect(() => core.buildSingleTermsFeatures()).toThrow("aborted");
    expect([...core.terms.values()].map((term) => term.h)).toEqual([0, 0]);
  });

  it("invalidates term scores after recording a new occurrence", () => {
    const core = new DataCore("alpha beta", new Set());
    core.buildSingleTermsFeatures(["wfreq"]);
    core.getTerm("alpha").addOccur("p", 0, 2, 2);
    core.buildMultTermsFeatures();
    expect(core.getTerm("beta").h).toBe(2);
  });

  it("detects a non-finite composed result from finite custom scores", () => {
    expect(() => extractKeywords("alpha beta", { singleWordScorer: { score: () => -1 } })).toThrow(/finite/);
    expect(extractKeywords("alpha", { singleWordScorer: { score: () => 0 } })).toEqual([["alpha", 0]]);
  });

  it("rejects non-finite similarity and mutated filter scores", () => {
    expect(() => extractKeywords("alpha beta", { dedupStrategy: () => NaN })).toThrow(/dedupStrategy.*finite/);
    expect(() => extractKeywords("alpha beta", {
      candidateFilter(candidate) {
        Object.assign(candidate, { score: Infinity });
        return true;
      },
    })).toThrow(/candidateFilter.*finite/);
  });

  it("rejects invalid sentence IDs without updating counts", () => {
    const core = new DataCore("alpha", new Set());
    for (const id of [-1, 0.5, NaN]) {
      expect(() => core.addOrUpdateComposedWord(core.buildCandidate("alpha"), id)).toThrow(/sentenceId/);
    }
    expect(core.candidates.get("alpha")).toMatchObject({ sentenceIds: [0], tf: 1 });
  });

  it("uses virtual frequency for a detached candidate by default", () => {
    const core = new DataCore("alpha beta", new Set());
    core.buildSingleTermsFeatures();
    const detached = core.buildCandidate("alpha");
    detached.updateH();
    expect(Number.isFinite(detached.h)).toBe(true);
    expect(detached.h).toBeGreaterThan(0);
  });

  it("retains a live location list after the first public read", () => {
    const core = new DataCore("alpha", new Set());
    const candidate = core.candidates.get("alpha")!;
    const ids = candidate.sentenceIds;
    expect(ids).toEqual([0]);
    core.addOrUpdateComposedWord(core.buildCandidate("alpha"), 3);
    core.addOrUpdateComposedWord(core.buildCandidate("alpha"), 1);
    expect(candidate.sentenceIds).toBe(ids);
    expect(ids).toEqual([0, 1, 3]);
    const detached = core.buildCandidate("alpha");
    expect(detached.sentenceIds).toEqual([]);
  });

  it("keeps sorted distinct sentence IDs even across reads and out-of-order replay", async () => {
    const id = fc.integer({ min: 0, max: 10 });
    await fc.assert(fc.property(fc.uniqueArray(id, { minLength: 2, maxLength: 2 }), fc.array(id), fc.boolean(),
      (firstTwo, rest, readEmpty) => {
        const core = new DataCore("Alpha. Alpha.", new Set());
        const candidate = core.buildCandidate("alpha alpha");
        if (readEmpty) expect(candidate.sentenceIds).toEqual([]);
        // Exercise the inline and array representations with a guaranteed
        // earlier second ID. Then replay arbitrary mentions, including duplicates.
        const ids = [...firstTwo].sort((a, b) => b - a).concat(rest);
        for (const value of ids) core.addOrUpdateComposedWord(candidate, value);
        expect(candidate.tf).toBe(ids.length);
        expect(candidate.sentenceIds).toEqual([...new Set(ids)].sort((a, b) => a - b));
      }));
  });
});
