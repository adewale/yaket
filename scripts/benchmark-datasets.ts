import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { benchmarkPython } from "./python-yake.js";

import { extractKeywordDetails } from "../src/index.js";

type DatasetName = "inspec" | "semeval2010";
type ParsedArgs = { datasets: DatasetName[]; limit: number };

type Example = {
  id: string;
  text: string;
  gold: string[];
};

const { datasets, limit } = parseArgs(process.argv.slice(2));
const reportParts: string[] = [
  "# Dataset Benchmarks",
  "",
  "These benchmark scripts compare Yaket to upstream Python YAKE on standard keyphrase datasets.",
  "",
  "The first test rows are joined with spaces. Precision uses lowercase exact matches to BIO annotations.",
  "Both runtimes warm up before timing. Times include extractor construction and extraction, excluding startup and IPC.",
  "",
];

for (const dataset of datasets) {
  const examples = await loadDatasetExamples(dataset, limit);
  const reference = benchmarkPython(examples.map(({ text }) => ({ text })));
  extractKeywordDetails("Warm up Yaket extraction.", { top: 10 });
  const results = examples.map((example, i) => {
    const start = performance.now();
    const details = extractKeywordDetails(example.text, { language: "en", n: 3, top: 10 });
    const yaketMs = performance.now() - start;
    const { keywords, durationMs } = reference[i]!;
    if (!keywords.length || !details.length) throw new Error(`Empty extraction for ${dataset}/${example.id}`);
    return {
      example, yaketMs, pythonMs: durationMs,
      yaket: details.map(({ normalizedKeyword }) => normalizedKeyword),
      python: keywords.map(([keyword]) => keyword.toLowerCase()),
    };
  });

  const avgTop10Overlap = average(results.map((result) => overlapCount(result.yaket, result.python)));
  const avgPrecisionAt10 = average(results.map((result) => precisionAtK(result.yaket, result.example.gold, 10)));
  const avgPythonPrecisionAt10 = average(results.map((result) => precisionAtK(result.python, result.example.gold, 10)));
  const yaketDuration = average(results.map((result) => result.yaketMs));
  const pythonDuration = average(results.map((result) => result.pythonMs));

  reportParts.push(
    `## ${dataset}`,
    "",
    `- examples evaluated: ${results.length}`,
    `- average top-10 overlap with Python YAKE: ${avgTop10Overlap.toFixed(2)}`,
    `- Yaket precision@10 against gold keyphrases: ${avgPrecisionAt10.toFixed(3)}`,
    `- Python YAKE precision@10 against gold keyphrases: ${avgPythonPrecisionAt10.toFixed(3)}`,
    `- average Yaket runtime per document (ms): ${yaketDuration.toFixed(2)}`,
    `- average Python YAKE runtime per document (ms): ${pythonDuration.toFixed(2)}`,
    "",
    "### Sample document",
    "",
    `- id: ${results[0]!.example.id}`,
    `- Yaket top-5: ${results[0]!.yaket.slice(0, 5).join(", ")}`,
    `- Python top-5: ${results[0]!.python.slice(0, 5).join(", ")}`,
    `- Gold keyphrases: ${results[0]!.example.gold.slice(0, 10).join(", ")}`,
    "",
  );
}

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
