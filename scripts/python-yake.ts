import { spawnSync } from "node:child_process";

import type { KeywordScore } from "../src/index.js";

interface PythonSample {
  text: string;
  language?: string;
  n?: number;
  top?: number;
  dedupLim?: number;
  dedupFunc?: string;
  windowSize?: number;
  features?: readonly string[] | null;
}

interface PythonMeasurement {
  keywords: KeywordScore[];
  durationMs: number;
}

const script = `
import json, sys, time, yake
samples = json.load(sys.stdin)
# YAKE prints a warning when a stopword list is not UTF-8.
output, sys.stdout = sys.stdout, sys.stderr
yake.KeywordExtractor().extract_keywords('Warm up Python extraction.')
for sample in samples:
    start = time.perf_counter()
    keywords = yake.KeywordExtractor(**sample['options']).extract_keywords(sample['text'])
    elapsed = (time.perf_counter() - start) * 1000
    print(json.dumps(dict(keywords=keywords, durationMs=elapsed), allow_nan=False), file=output)
`;

/** One interpreter per batch. Only construction and extraction are timed inside Python. */
export function benchmarkPython(samples: readonly PythonSample[]): PythonMeasurement[] {
  if (samples.length === 0) return [];
  const input = samples.map((sample) => ({
    text: sample.text,
    options: {
      lan: sample.language ?? "en",
      n: sample.n ?? 3,
      top: sample.top ?? 10,
      dedup_lim: sample.dedupLim ?? 0.9,
      dedup_func: sample.dedupFunc ?? "seqm",
      window_size: sample.windowSize ?? 1,
      features: sample.features ?? null,
    },
  }));
  const run = spawnSync("python3", ["-c", script], {
    input: JSON.stringify(input),
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, PYTHONPATH: process.env["YAKET_PYTHONPATH"] ?? "/tmp/yake" },
  });
  if (run.error != null) throw run.error;
  if (run.status !== 0) throw new Error(run.stderr.trim() || "Python YAKE failed");
  const lines = run.stdout.trim().split("\n");
  if (lines.length !== samples.length) throw new Error("Incomplete Python YAKE response");
  return lines.map((line) => {
    const result = JSON.parse(line) as Partial<PythonMeasurement> | null;
    if (!Number.isFinite(result?.durationMs) || !Array.isArray(result?.keywords)
      || !result.keywords.every((pair) => Array.isArray(pair) && pair.length === 2
        && typeof pair[0] === "string" && Number.isFinite(pair[1]))) {
      throw new Error("Invalid Python YAKE measurement");
    }
    return { keywords: result.keywords, durationMs: result.durationMs! };
  });
}
