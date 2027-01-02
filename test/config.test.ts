import { describe, expect, it } from "vitest";

import * as fc from "fast-check";
import { DataCore, DEFAULT_YAKE_OPTIONS, parseYakeOptions } from "../src/index.js";

describe("parseYakeOptions", () => {
  it("returns canonical defaults from one shared source", () => {
    const parsed = parseYakeOptions();
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value).toEqual(DEFAULT_YAKE_OPTIONS);
  });

  it("normalizes dedupFunc case once at the public boundary", () => {
    const parsed = parseYakeOptions({ dedupFunc: "JARO" });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.dedupFunc).toBe("jaro");
  });

  it("rejects removed option aliases without constructing an extractor", () => {
    const parsed = parseYakeOptions({ lan: "pt" } as never);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.error.message).toMatch(/lan/);
    expect(parsed.error.message).toMatch(/language/);
  });

  it("rejects unknown feature names at the config boundary", () => {
    expect(parseYakeOptions({ features: ["wfreq", "KPF"] }).ok).toBe(true);

    const parsed = parseYakeOptions({ features: ["not-a-feature"] as never });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.error.message).toMatch(/Unknown feature/);
  });

  it("snapshots validated features and rejects null entries in JS options", () => {
    const features: Array<"wfreq" | "wpos"> = ["wfreq"];
    const parsed = parseYakeOptions({ features });
    features.push("wpos");
    expect(parsed.ok && parsed.value.features).toEqual(["wfreq"]);
    for (const entry of [null, undefined]) {
      expect(parseYakeOptions({ features: [entry] as never }).ok).toBe(false);
    }
  });

  it("rejects unknown dedup functions at the config boundary", () => {
    const parsed = parseYakeOptions({ dedupFunc: "sequencematcher" });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;

    expect(parsed.error.message).toMatch(/sequencematcher/);
    expect(parsed.error.message).toMatch(/seqm/);
  });

  it("rejects non-positive or non-integer count options at the config boundary", () => {
    for (const options of [{ n: 0 }, { n: 1.5 }, { top: 0 }, { windowSize: -1 }]) {
      const parsed = parseYakeOptions(options);
      expect(parsed.ok).toBe(false);
      if (parsed.ok) return;
      expect(parsed.error.message).toMatch(/positive integer/);
    }
  });

  it("rejects unsafe counts and malformed untyped values through the result API", () => {
    for (const key of ["n", "top", "windowSize"]) {
      expect(parseYakeOptions({ [key]: Number.MAX_SAFE_INTEGER + 1 }).ok).toBe(false);
    }
    expect(parseYakeOptions({ features: "wfreq" } as never).ok).toBe(false);
    expect(parseYakeOptions({ dedupFunc: 1 } as never).ok).toBe(false);
  });

  it("bounds per-length counters by the longest input sentence even for large n", async () => {
    await fc.assert(fc.property(fc.integer({ min: 4, max: 1000 }), (n) => {
      const core = new DataCore("alpha beta gamma\n\nDelta", new Set(), { n });
      expect(Object.keys(core.freqNs)).toEqual(["1", "2", "3"]);
      expect(core.freqNs[2]).toBe(2);
      expect(core.freqNs[3]).toBe(1);
    }));
  });

  it("keeps improvements off by default and rejects values that are not boolean", () => {
    expect(parseYakeOptions({})).toMatchObject({ ok: true, value: { improvements: false } });
    expect(parseYakeOptions({ improvements: true })).toMatchObject({ ok: true, value: { improvements: true } });
    const parsed = parseYakeOptions({ improvements: "false" as unknown as boolean });
    expect(parsed).toMatchObject({ ok: false, error: { message: expect.stringMatching(/improvements/) as string } });
  });

  it("rejects invalid dedupLim values at the config boundary while keeping >=1 as the no-dedup mode", () => {
    for (const dedupLim of [-0.1, NaN, Infinity]) {
      const parsed = parseYakeOptions({ dedupLim });
      expect(parsed.ok).toBe(false);
      if (parsed.ok) return;
      expect(parsed.error.message).toMatch(/dedupLim/);
    }

    const noDedup = parseYakeOptions({ dedupLim: 1.5 });
    expect(noDedup.ok).toBe(true);
  });
});
