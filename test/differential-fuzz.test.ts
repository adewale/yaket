import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { KeywordExtractor } from "../src/index.js";
import { referenceCases } from "./fixtures/reference.js";
import { benchmarkPython } from "../scripts/python-yake.js";
import { hasPythonReference, pythonReferenceSha } from "./helpers/python-reference.js";

const differentialBaseFixtures = referenceCases.filter(
  (fixture) => fixture.options.language === "en" && fixture.name !== "english-special-characters",
);

describe.skipIf(!hasPythonReference)("differential fuzzing against Python YAKE", () => {
  it("matches Python YAKE on mutated English fixtures with Unicode and long-text perturbations", () => {
    expectMatchesPython(buildMutatedSamples());
  });

  it("matches Python YAKE on generated, shrinkable text perturbations", async () => {
    await fc.assert(
      fc.property(fc.array(generatedSampleArbitrary, { minLength: 4, maxLength: 8 }), (samples) => {
        expectMatchesPython(samples);
      }),
      { numRuns: 10 },
    );
  }, 30_000);
});

const generatedEnglishFragmentArbitrary = fc.constantFrom(
  "data science",
  "machine learning",
  "natural language processing",
  "quoted phrase",
  "naïve café",
);

const generatedUnicodeFragmentArbitrary = fc.oneof(
  fc.array(fc.constantFrom("🙂", "🚀"), {
    minLength: 1,
    maxLength: 8,
  }).map((characters) => characters.join("")),
  fc.array(fc.constantFrom("你", "好", "世", "界"), {
    minLength: 1,
    maxLength: 8,
  }).map((characters) => characters.join("")),
  fc.array(fc.constantFrom("م", "ر", "ح", "ب", "ا"), {
    minLength: 1,
    maxLength: 8,
  }).map((characters) => characters.join("")),
);

const generatedSampleArbitrary = fc
  .tuple(
    fc.integer({ min: 0, max: differentialBaseFixtures.length - 1 }),
    generatedEnglishFragmentArbitrary,
    fc.array(generatedUnicodeFragmentArbitrary, { maxLength: 10 }),
    fc.constantFrom(" ", "  ", "\n", "\t"),
  )
  .map(([fixtureIndex, englishFragment, unicodeFragments, separator]) => {
    const fixture = differentialBaseFixtures[fixtureIndex]!;
    return {
      name: "generated",
      text: `${fixture.text}${separator}${[englishFragment, ...unicodeFragments].join(separator)}`,
      options: { ...fixture.options },
    };
  });

type DifferentialSample = ReturnType<typeof buildMutatedSamples>[number];

function expectMatchesPython(samples: DifferentialSample[]): void {
  const reference = benchmarkPython(samples.map(({ text, options }) => ({ text, ...options })));

  for (const [i, sample] of samples.entries()) {
    const actual = new KeywordExtractor(sample.options).extractKeywords(sample.text).map(([keyword, score]) => [keyword.toLowerCase(), score] as const);
    const python = reference[i]!.keywords;
    expect(python.length, sample.name).toBeGreaterThan(0);
    expect(actual).toHaveLength(python.length);

    for (let index = 0; index < python.length; index += 1) {
      expect(actual[index]![0]).toBe(python[index]![0].toLowerCase());
      expect(
        Math.abs(actual[index]![1] - python[index]![1]),
        `score mismatch for ${sample.name}/${actual[index]![0]} against YAKE ${pythonReferenceSha}: Yaket=${actual[index]![1]}, Python=${python[index]![1]}`,
      ).toBeLessThanOrEqual(1e-12);
    }
  }
}

function buildMutatedSamples() {
  const mutations = [
    { suffix: ' "quoted…"', tag: "quotes-ellipsis" },
    { suffix: " Emoji 🙂 rocket 🚀", tag: "emoji" },
    { suffix: " 你好世界 再见世界", tag: "cjk" },
    { suffix: " مرحبا بالعالم؟", tag: "arabic" },
    { suffix: ` ${Array.from({ length: 40 }, () => "data science machine learning").join(" ")}`, tag: "long-tail" },
  ];

  return differentialBaseFixtures.flatMap((fixture) => mutations.map((mutation) => ({
    name: `${fixture.name}-${mutation.tag}`,
    text: `${fixture.text}${mutation.suffix}`,
    options: { ...fixture.options },
  })));
}
