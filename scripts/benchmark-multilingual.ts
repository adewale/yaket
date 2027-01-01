import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";

import { extractKeywords } from "../src/index.js";
import { compareRankings, multilingualCases } from "../test/fixtures/multilingual.js";
import { pythonReferenceSha } from "../test/helpers/python-reference.js";
import { benchmarkPython } from "./python-yake.js";

const write = process.argv.includes("--write");
const reference = runReference();
extractKeywords("Warm up Yaket extraction.");
const rows = multilingualCases.map(({ name, language, text, top, expected }, index) => {
  const start = performance.now();
  const keywords = extractKeywords(text, { language, n: 3, top });
  const durationMs = performance.now() - start;
  const actual = keywords.map(([keyword]) => keyword);
  const python = reference?.[index]?.keywords;
  const ranked = python?.map(([keyword]) => keyword) ?? expected;
  const { shared, sameRank } = compareRankings(actual, ranked);
  const firstMismatch = ranked.findIndex((keyword, i) => keyword !== actual[i]);
  const scores = new Map(python);
  const deltas = keywords.flatMap(([keyword, score]) => {
    const other = scores.get(keyword);
    return other == null ? [] : [Math.abs(score - other)];
  });
  return {
    name, language, top, durationMs, shared, sameRank,
    prefix: firstMismatch < 0 ? ranked.length : firstMismatch,
    maxDelta: deltas.length === 0 ? "—" : Math.max(...deltas).toExponential(2),
  };
});

const total = rows.reduce((sum, row) => sum + row.top, 0);
const membership = rows.reduce((sum, row) => sum + row.shared, 0);
const exact = rows.reduce((sum, row) => sum + row.sameRank, 0);
const languages = new Set(rows.map((row) => row.language)).size;
const source = reference == null ? "frozen Python rankings" : `Python YAKE \`${pythonReferenceSha}\``;
const report = [
  "# Multilingual benchmark",
  "",
  `Yaket matched **${membership}/${total} keywords** and **${exact}/${total} positions** against ${source}.`,
  `The [corpus](../../test/fixtures/multilingual.ts) contains ${rows.length} documents in ${languages} languages. It uses up to three words per keyword, default deduplication and the top ten results except for the longer Portuguese sample, which uses forty.`,
  "",
  "Both systems use their default stopwords. The Italian capital-city sample has a score difference because Python retains a trailing space in the stopword entry for `città` and Yaket trims it.",
  "",
  "The prefix counts uninterrupted matches starting at rank one. The last column compares scores for shared keywords regardless of rank.",
  "",
  "| Document | Language | Shared keywords | Same rank | Prefix | Max absolute score difference |",
  "|---|---|---:|---:|---:|---:|",
  ...rows.map(({ name, language, top, shared, sameRank, prefix, maxDelta }) =>
    `| ${name} | ${language} | ${shared}/${top} | ${sameRank}/${top} | ${prefix} | ${maxDelta} |`),
  "",
  "## Timing",
  "",
  "Median across documents, with one timed extraction per input after a warmup. Timings include extractor construction and exclude process startup. Use the core benchmark for repeated measurements.",
  "",
  `- Yaket took ${median(rows.map((row) => row.durationMs)).toFixed(2)} ms per document.`,
  ...(reference == null ? [] : [`- Python YAKE took ${median(reference.map((row) => row.durationMs)).toFixed(2)} ms per document.`]),
  "",
].join("\n");

if (write) {
  const outputPath = resolve("docs/benchmarks/multilingual.md");
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, report);
}
process.stdout.write(report);

function runReference() {
  try {
    return benchmarkPython(multilingualCases);
  } catch (error) {
    if (write || process.env["YAKET_REQUIRE_PYTHON_REFERENCE"] === "1") throw error;
    process.stderr.write(`Python YAKE unavailable. Using frozen rankings. ${String(error)}\n`);
    return null;
  }
}

function median(values: number[]): number {
  values.sort((left, right) => left - right);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 0 ? (values[mid - 1]! + values[mid]!) / 2 : values[mid]!;
}
