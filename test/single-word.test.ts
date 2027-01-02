import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { DirectedGraph } from "../src/graph.js";
import { SingleWord } from "../src/SingleWord.js";

describe("SingleWord scoring state", () => {
  it("enables casing and spread independently with their expected denominators", async () => {
    await fc.assert(fc.property(fc.integer({ min: 2, max: 12 }), fc.integer({ min: 2, max: 20 }), (count, sentences) => {
      const term = new SingleWord("alpha", 0, new DirectedGraph());
      for (let i = 0; i < count; i++) term.addOccur("a", 0, i, i);
      const stats = { avgTf: count, maxTf: count, stdTf: 0, numberOfSentences: sentences };
      term.updateH(stats, ["wcase"]);
      expect(term.wcase).toBeCloseTo(count / (1 + Math.log(count)), 14);
      expect(term.h).toBeCloseTo((1 + Math.log(count)) / count, 12);
      term.updateH(stats, ["wspread"]);
      expect(term.wspread).toBe(1 / sentences);
      expect(term.h).toBeCloseTo(sentences, 12);
    }));
  });

  it("clears disabled features when rescoring an existing term", () => {
    const graph = new DirectedGraph();
    graph.incrementEdge(0, 1);
    graph.incrementEdge(1, 2);
    const term = new SingleWord("alpha", 1, graph);
    term.addOccur("a", 0, 0, 0);
    const stats = { maxTf: 1, avgTf: 1, stdTf: 0, numberOfSentences: 1 };
    term.updateH(stats);
    const baseline = term.h;
    term.updateH(stats, []);
    expect(term).toMatchObject({ pl: 0, pr: 0, wfreq: 0, wspread: 0, wcase: 0, wrel: 1, wpos: 1, h: 1 });
    term.updateH(stats, ["wpos"]);
    expect(term.h).toBe(Math.log(1.0986122886681098));
    term.updateH(stats);
    expect(term.h).toBe(baseline);
  });

  it("rounds ln(3) consistently for casing as well as position", () => {
    const term = new SingleWord("google", 0, new DirectedGraph());
    for (let i = 0; i < 3; i++) term.addOccur("n", i, 0, i);
    term.updateH({ maxTf: 3, avgTf: 3, stdTf: 0, numberOfSentences: 3 });
    expect(term.wcase).toBe(3 / (1 + 1.0986122886681098));
  });

  it("uses the correctly rounded inner logarithm for first-sentence positions", () => {
    const term = new SingleWord("alpha", 0, new DirectedGraph());
    term.addOccur("p", 0, 0, 0);
    term.updateH({ maxTf: 1, avgTf: 1, stdTf: 0, numberOfSentences: 1 });
    expect(term.wpos).toBe(Math.log(1.0986122886681098));
  });

  it("starts as a non-stopword and records occurrence metadata exactly", () => {
    const graph = new DirectedGraph();
    const term = new SingleWord("alpha", 1, graph);

    expect(term.stopword).toBe(false);
    term.addOccur("a", 2, 4, 10);
    term.addOccur("n", 0, 1, 1);
    term.addOccur("p", 2, 5, 11);

    expect(term.tf).toBe(3);
    expect(term.tfA).toBe(1);
    expect(term.tfN).toBe(1);
    expect([...term.occurs.entries()]).toEqual([
      [2, [[4, 10], [5, 11]]],
      [0, [[1, 1]]],
    ]);
  });

  it("computes all single-word features from graph and occurrence state", () => {
    const graph = new DirectedGraph();
    const left = new SingleWord("left", 0, graph);
    const term = new SingleWord("alpha", 1, graph);
    const right = new SingleWord("right", 2, graph);
    for (const item of [left, term, right]) {
      graph.addNode(item.id);
    }

    term.addOccur("a", 2, 4, 10);
    term.addOccur("n", 0, 1, 1);
    term.addOccur("p", 4, 2, 20);
    graph.incrementEdge(left.id, term.id, 2);
    graph.incrementEdge(term.id, right.id, 3);
    graph.incrementEdge(term.id, left.id, 1);

    term.updateH({ maxTf: 5, avgTf: 2, stdTf: 1, numberOfSentences: 5 }, null);

    expect(term.pl).toBeCloseTo(0.2, 12);
    expect(term.pr).toBeCloseTo(0.4, 12);
    expect(term.wrel).toBeCloseTo(1.6, 12);
    expect(term.wfreq).toBeCloseTo(1, 12);
    expect(term.wspread).toBeCloseTo(0.6, 12);
    expect(term.wcase).toBeCloseTo(0.4765053580405044, 12);
    expect(term.wpos).toBeCloseTo(0.4758849953271106, 12);
    expect(term.h).toBeCloseTo(0.5156879305428768, 12);
  });

  it("invalidates graph metrics for direct edits and explicit resets", () => {
    const graph = new DirectedGraph();
    const left = new SingleWord("left", 0, graph);
    const term = new SingleWord("alpha", 1, graph);
    const right = new SingleWord("right", 2, graph);
    for (const item of [left, term, right]) {
      graph.addNode(item.id);
    }

    term.addOccur("p", 0, 0, 0);
    term.addOccur("p", 1, 0, 1);
    graph.incrementEdge(term.id, right.id, 1);
    term.updateH({ maxTf: 2, avgTf: 1, stdTf: 0, numberOfSentences: 2 }, null);
    const cachedH = term.h;

    graph.incrementEdge(left.id, term.id, 4);
    term.updateH({ maxTf: 2, avgTf: 1, stdTf: 0, numberOfSentences: 2 }, null);
    expect(term.h).toBeGreaterThan(cachedH);
    expect(term.wrel).toBeCloseTo(2.25, 12);

    term.invalidateGraphCache();
    term.updateH({ maxTf: 2, avgTf: 1, stdTf: 0, numberOfSentences: 2 }, null);
    expect(term.h).toBeGreaterThan(cachedH);
    expect(term.wrel).toBeCloseTo(2.25, 12);
  });

  it("feature filters update only the selected feature families", () => {
    const graph = new DirectedGraph();
    const term = new SingleWord("alpha", 1, graph);
    graph.addNode(term.id);
    term.addOccur("a", 0, 0, 0);
    term.addOccur("p", 1, 0, 1);

    term.updateH({ maxTf: 2, avgTf: 1, stdTf: 0, numberOfSentences: 2 }, ["wfreq"]);

    expect(term.wfreq).toBe(2);
    expect(term.wrel).toBe(1);
    expect(term.wspread).toBe(0);
    expect(term.wcase).toBe(0);
    expect(term.wpos).toBe(1);
    expect(term.h).toBeCloseTo(1 / 2, 12);
  });
});
