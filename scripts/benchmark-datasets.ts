import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";

import { extractKeywords } from "../src/index.js";
import { pythonReferenceSha } from "../test/helpers/python-reference.js";
import { benchmarkPython } from "./python-yake.js";

type DatasetName = "inspec" | "semeval2010";
type ParsedArgs = { datasets: DatasetName[]; limit: number };
type Example = {
  id: string;
  text: string;
  gold: string[];
};

const { datasets, limit } = parseArgs(process.argv.slice(2));
const options = { language: "en", n: 3, top: 10, dedupLim: 0.9, dedupFunc: "seqm", windowSize: 1 } as const;
const scoreTolerance = 1e-12;
const packageVersion = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;
const pythonVersion = spawnSync("python3", ["-c", `
import importlib.metadata, json, platform, unicodedata
print(json.dumps(dict(python=platform.python_version(), unicode=unicodedata.unidata_version,
    dependencies={name: importlib.metadata.version(name) for name in ['numpy','segtok','regex','jellyfish','networkx']})))
`], { encoding: "utf8" });
if (pythonVersion.status !== 0) throw new Error(pythonVersion.stderr || "Unable to identify Python runtime");
const reportParts: string[] = [
  "# Dataset Benchmarks",
  "",
  "These benchmark scripts compare Yaket to upstream Python YAKE on standard keyphrase datasets.",
  "",
  `- measured at: ${new Date().toISOString()}`,
  `- Yaket package version: ${packageVersion}; source checkout, not dist`,
  `- Node: ${process.version}; Unicode: ${process.versions["unicode"]}; ${process.platform}/${process.arch}; ${cpus()[0]?.model ?? "unknown CPU"}`,
  `- Python YAKE commit: \`${pythonReferenceSha}\``,
  `- Python environment: \`${pythonVersion.stdout.trim()}\``,
  `- options: \`${JSON.stringify(options)}\`; default features and bundled stopwords; improvements disabled`,
  `- score comparison: absolute error <= ${scoreTolerance}, checked on every returned rank`,
  "",
  "The first test rows are joined with spaces; these are tokenized dataset documents, NOT original raw prose.",
  "Precision uses lowercase exact matches to BIO annotations (no stemming or punctuation normalization).",
  "Overlap ignores case; rank and score comparisons use the original returned keyword spelling.",
  "Both runtimes warm up before timing. Times include extractor construction and extraction, excluding startup and IPC.",
  "Each document is timed once; these environment-dependent means are not a repeated performance study.",
  "",
];

for (const dataset of datasets) {
  const examples = await loadDatasetExamples(dataset, limit);
  const reference = benchmarkPython(examples.map(({ text }) => ({ text, ...options })));
  extractKeywords("Warm up Yaket extraction.", options);
  const results = examples.map((example, i) => {
    const start = performance.now();
    const actual = extractKeywords(example.text, options);
    const yaketMs = performance.now() - start;
    const { keywords, durationMs } = reference[i]!;
    if (!keywords.length || !actual.length) throw new Error(`Empty extraction for ${dataset}/${example.id}`);
    const sameRank = keywords.filter(([keyword], rank) => keyword === actual[rank]?.[0]).length;
    const maxScoreDelta = actual.length === keywords.length
      ? Math.max(...actual.map(([, score], rank) => Math.abs(score - keywords[rank]![1])))
      : Infinity;
    return {
      example, yaketMs, pythonMs: durationMs, sameRank, maxScoreDelta,
      exactRanking: actual.length === keywords.length && sameRank === keywords.length,
      yaket: actual.map(([keyword]) => keyword.toLowerCase()),
      python: keywords.map(([keyword]) => keyword.toLowerCase()),
    };
  });
  const discrepancies = results.filter((result) => !result.exactRanking || result.maxScoreDelta > scoreTolerance);
  // Only rerun divergent rows without deduplication to distinguish scoring from filtering drift.
  const unfilteredReference = benchmarkPython(discrepancies.map(({ example }) => ({ text: example.text, ...options, dedupLim: 1 })));
  const diagnostics = discrepancies.map((result, index) => {
    const actual = extractKeywords(result.example.text, { ...options, dedupLim: 1 });
    const expected = unfilteredReference[index]!.keywords;
    const matches = actual.length === expected.length && actual.every(([keyword, score], rank) =>
      keyword === expected[rank]![0] && Math.abs(score - expected[rank]![1]) <= scoreTolerance);
    return `- ${result.example.id}: ${result.sameRank}/10 same ranks; max rank-aligned score error ${result.maxScoreDelta.toExponential(3)}; dedupLim=1 ${matches ? "matches" : "still differs"}`;
  });
  const avgTop10Overlap = average(results.map((result) => overlapCount(result.yaket, result.python)));
  const avgPrecisionAt10 = average(results.map((result) => precisionAtK(result.yaket, result.example.gold, 10)));
  const avgPythonPrecisionAt10 = average(results.map((result) => precisionAtK(result.python, result.example.gold, 10)));
  const sameRank = results.reduce((sum, result) => sum + result.sameRank, 0);
  const digest = createHash("sha256").update(JSON.stringify(examples)).digest("hex");

  reportParts.push(
    `## ${dataset}`,
    "",
    `- source: https://datasets-server.huggingface.co/rows?dataset=midas%2F${dataset}&config=extraction&split=test&offset=0&length=${limit}`,
    `- SHA-256 of parsed examples (id, joined text, deduplicated BIO gold): \`${digest}\``,
    `- examples evaluated: ${results.length}`,
    `- average top-10 overlap with Python YAKE: ${avgTop10Overlap.toFixed(2)}`,
    `- exact returned rankings: ${results.filter((result) => result.exactRanking).length}/${results.length} documents; ${sameRank}/${results.length * options.top} positions`,
    `- all ranks and scores within tolerance: ${results.length - discrepancies.length}/${results.length} documents`,
    `- maximum rank-aligned absolute score error: ${Math.max(...results.map((result) => result.maxScoreDelta)).toExponential(3)}`,
    `- Yaket precision@10 against gold keyphrases: ${avgPrecisionAt10.toFixed(3)}`,
    `- Python YAKE precision@10 against gold keyphrases: ${avgPythonPrecisionAt10.toFixed(3)}`,
    `- average Yaket runtime per document (ms): ${average(results.map((result) => result.yaketMs)).toFixed(2)}`,
    `- average Python YAKE runtime per document (ms): ${average(results.map((result) => result.pythonMs)).toFixed(2)}`,
    "",
    "### Discrepancy investigation",
    "",
    ...(diagnostics.length ? diagnostics : ["No returned keyword, rank, or score discrepancy in these rows. No production fix is indicated by this sample."]),
    "",
    "### Sample document",
    "",
    `- id: ${results[0]!.example.id}`,
    `- Yaket top-5: ${results[0]!.yaket.slice(0, 5).join(", ")}`,
    `- Python top-5: ${results[0]!.python.slice(0, 5).join(", ")}`,
    `- Gold keyphrases: ${results[0]!.example.gold.slice(0, 10).map((phrase) => `\`${phrase}\``).join(", ")}`,
    "",
  );
}

reportParts.push(
  "## Interpretation and reproduction",
  "",
  "Earlier reports may use different revisions or row counts; compare recorded inputs, options, and runtimes before attributing drift.",

  "This report checks the full returned top ten, not all candidates. Agreement with Python is compatibility, not annotation quality.",
  "The dataset server is mutable and its response does not pin a repository revision; the parsed-input hash detects changed samples.",
  "These are leading test rows, not a random sample or the entire split; BIO annotations and space-joined punctuation limit generalization to raw prose.",
  "See the [multilingual report](multilingual.md) for separate raw versus punctuation-spaced mixed-script inputs.",
  "",
  "```sh",
  "export PATH=\"/tmp/yaket-python-venv/bin:$PATH\"",
  "export YAKET_PYTHONPATH=/tmp/yaket-python-reference",
  `npm run benchmark:datasets:write -- --limit ${limit}`,
  "```",
  "",
);
if (process.argv.includes("--write")) {
  const outputPath = resolve(process.cwd(), "docs/benchmarks/inspec-semeval.md");
  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, reportParts.join("\n"));
}
process.stdout.write(`${reportParts.join("\n")}\n`);

function parseArgs(argv: string[]): ParsedArgs {
  const requested = argv.filter((item): item is DatasetName => item === "inspec" || item === "semeval2010");
  const limitFlagIndex = argv.findIndex((item) => item === "--limit");
  const limit = limitFlagIndex >= 0 ? Number(argv[limitFlagIndex + 1] ?? 50) : 50;

  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError("--limit must be between 1 and 100");
  return {
    datasets: requested.length > 0 ? requested : ["inspec", "semeval2010"],
    limit,
  };
}

async function loadDatasetExamples(dataset: DatasetName, limit: number): Promise<Example[]> {
  const url = `https://datasets-server.huggingface.co/rows?dataset=midas%2F${dataset}&config=extraction&split=test&offset=0&length=${limit}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Failed to load ${dataset} dataset: ${response.status}`);
  }

  const payload = await response.json() as {
    rows: Array<{
      truncated_cells?: string[];
      row: {
        id?: string | number;
        document?: string[];
        doc_bio_tags?: string[];
      };
    }>;
  };

  if (payload.rows.length !== limit) throw new Error(`Expected ${limit} complete rows for ${dataset}`);
  return payload.rows.map(({ row, truncated_cells }, index) => {
    const tokens = row.document ?? [];
    const tags = row.doc_bio_tags ?? [];
    if (truncated_cells?.length || !tokens.length || tags.length !== tokens.length) {
      throw new Error(`Incomplete row for ${dataset} at index ${index}`);
    }

    return {
      id: String(row.id ?? index),
      text: tokens.join(" "),
      gold: extractBioKeyphrases(tokens, tags),
    };
  });
}

function overlapCount(left: string[], right: string[]): number {
  const a = new Set(left);
  const b = new Set(right);
  return [...a].filter((item) => b.has(item)).length;
}

function precisionAtK(predicted: string[], gold: string[], top: number): number {
  return top === 0 ? 0 : overlapCount(predicted.slice(0, top), gold) / top;
}

function average(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function extractBioKeyphrases(tokens: string[], tags: string[]): string[] {
  const phrases: string[] = [];
  let current: string[] = [];

  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    const tag = tags[index] ?? "O";

    if (tag === "B" || tag === "B-KP") {
      if (current.length > 0) {
        phrases.push(current.join(" ").toLowerCase());
      }
      current = [token];
      continue;
    }

    if ((tag === "I" || tag === "I-KP") && current.length > 0) {
      current.push(token);
      continue;
    }

    if (current.length > 0) {
      phrases.push(current.join(" ").toLowerCase());
      current = [];
    }
  }

  if (current.length > 0) {
    phrases.push(current.join(" ").toLowerCase());
  }

  return [...new Set(phrases)];
}
