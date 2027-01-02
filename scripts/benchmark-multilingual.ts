import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";

import { extractKeywords } from "../src/index.js";
import { compareRankings, multilingualCases } from "../test/fixtures/multilingual.js";
import { pythonReferenceSha } from "../test/helpers/python-reference.js";
import { benchmarkPython } from "./python-yake.js";

const write = process.argv.includes("--write");
const reference = runReference();
const packageVersion = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
const pythonVersion = reference == null ? null : spawnSync("python3", ["-c", `
import importlib.metadata, json, platform, unicodedata
print(json.dumps(dict(python=platform.python_version(), unicode=unicodedata.unidata_version,
    dependencies={name: importlib.metadata.version(name) for name in ['numpy','segtok','regex','jellyfish','networkx']})))
`], { encoding: "utf8" });
if (pythonVersion != null && pythonVersion.status !== 0) throw new Error(pythonVersion.stderr || "Unable to identify Python runtime");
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
    name, language, top, durationMs, shared, sameRank, ranked, scores, characters: text.length,
    prefix: firstMismatch < 0 ? ranked.length : firstMismatch,
    maxDelta: deltas.length === 0 ? "—" : Math.max(...deltas).toExponential(2),
  };
});

const total = rows.reduce((sum, row) => sum + row.top, 0);
const membership = rows.reduce((sum, row) => sum + row.shared, 0);
const exact = rows.reduce((sum, row) => sum + row.sameRank, 0);
const languages = new Set(rows.map((row) => row.language)).size;
const source = reference == null ? "frozen Python rankings" : `Python YAKE \`${pythonReferenceSha}\``;
const pairedRows = rows.filter((row) => row.name.endsWith("-raw")).flatMap((raw) => {
  const spaced = rows.find((row) => row.name === raw.name.replace(/-raw$/, "-spaced"));
  if (spaced == null) return [];
  const { shared, sameRank } = compareRankings(raw.ranked, spaced.ranked);
  const deltas = [...raw.scores].flatMap(([keyword, score]) => {
    const other = spaced.scores.get(keyword);
    return other == null ? [] : [Math.abs(score - other)];
  });
  return `| ${raw.name.replace(/-raw$/, "")} | ${raw.characters}/${spaced.characters} | ${shared}/${raw.top} | ${sameRank}/${raw.top} | ${deltas.length ? Math.max(...deltas).toExponential(3) : "—"} |`;
});
const report = [
  "# Multilingual benchmark",
  "",
  `Yaket matched **${membership}/${total} keywords** and **${exact}/${total} positions** against ${source}.`,
  `The [corpus](../../test/fixtures/multilingual.ts) contains ${rows.length} documents in ${languages} languages. It uses the top ten results for the original short samples, forty for the upstream Portuguese sample and extended English field report, and thirty for each medium-length mixed-script input.`,
  "",
  `- measured at: ${new Date().toISOString()}`,
  `- Yaket package version: ${packageVersion}; source checkout, not dist`,
  `- Node: ${process.version}; Unicode: ${process.versions["unicode"]}; ${process.platform}/${process.arch}; ${cpus()[0]?.model ?? "unknown CPU"}`,
  ...(pythonVersion == null ? [] : [`- Python environment: \`${pythonVersion.stdout.trim()}\``]),
  "- options: fixture language and top; n=3, dedupLim=0.9, dedupFunc=seqm, windowSize=1; default features and bundled stopwords; improvements disabled",
  "- live tests require identical returned lists and absolute score error <= 1e-12 at every rank",
  "- the seven new inputs also pin Python scores for offline regression tests",
  "",
  "Both systems use the same language option per input; no language detection, translation, or Unicode normalization is applied.",
  "",
  "The prefix counts uninterrupted matches starting at rank one. The last column compares scores for shared keywords regardless of rank.",
  "",
  "| Document | Language | Shared keywords | Same rank | Prefix | Max absolute score difference |",
  "|---|---|---:|---:|---:|---:|",
  ...rows.map(({ name, language, top, shared, sameRank, prefix, maxDelta }) =>
    `| ${name} | ${language} | ${shared}/${top} | ${sameRank}/${top} | ${prefix} | ${maxDelta} |`),
  "",
  "## Raw prose versus punctuation-spaced prose",
  "",
  "Three original medium-length documents (English, Russian, Arabic) include Latin, Cyrillic, Arabic, and unsegmented CJK text, repeated terms, accented and combining sequences, and three paragraphs each.",
  "The additional extended English field report is raw prose only: 10,523 UTF-16 code units and 1,525 whitespace-delimited words across distinct survey, laboratory, community, publishing, and interpretation sections. Its top forty provide longer-context scoring and deduplication coverage without repeating identical paragraphs.",
  "Each of the three medium-length raw documents has a separate punctuation-spaced counterpart: surround `. , ; : ! ? ( ) ، ؛ ؟ 。` with spaces, then collapse whitespace. This is a controlled input transformation, not a linguistic tokenizer or a reconstruction of dataset source prose. CJK words receive no internal spaces.",
  "Both forms are independently frozen from Python; they are NOT required to match each other. The table below compares Python outputs across forms, while the main table compares Yaket to Python for each form.",
  "",
  "| Pair | Raw/spaced UTF-16 length | Shared keywords | Same rank | Max shared-keyword score change |",
  "|---|---:|---:|---:|---:|",
  ...pairedRows,
  "",
  "Matching these examples does not imply general multilingual accuracy or CJK word segmentation. The corpus covers only these returned prefixes, languages, and options, not all candidates or possible scripts. Dataset compatibility and precision against annotations are measured [separately](inspec-semeval.md).",
  "",
  "## Timing",
  "",
  "Median across documents, with one timed extraction per input after a warmup. Timings include extractor construction and exclude process startup. Use the core benchmark for repeated measurements.",
  "",
  `- Yaket took ${median(rows.map((row) => row.durationMs)).toFixed(2)} ms per document.`,
  ...(reference == null ? [] : [`- Python YAKE took ${median(reference.map((row) => row.durationMs)).toFixed(2)} ms per document.`]),
  "",
  "## Reproduce",
  "",
  "The Python checkout is prepared by scripts/setup-python-parity.sh; dependencies are pinned in scripts/python-parity-requirements.txt. Use an isolated Python environment, not the system interpreter:",
  "",
  "```sh",
  "uv venv --python 3.12 --seed /tmp/yaket-python-venv",
  "export PATH=\"/tmp/yaket-python-venv/bin:$PATH\"",
  "export YAKET_PYTHONPATH=/tmp/yaket-python-reference",
  "# Only run setup when the checkout path does not already exist:",
  "bash scripts/setup-python-parity.sh",
  "YAKET_REQUIRE_PYTHON_REFERENCE=1 npm run test:python-parity",
  "npm run benchmark:multilingual:write",
  "```",
  "",
  "The benchmark can display frozen ranks when Python is unavailable, but `--write` requires the live oracle. Frozen-only output has no live score measurements and must not be read as current oracle verification.",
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
