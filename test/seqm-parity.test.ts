import { spawnSync } from "node:child_process";

import { describe, expect, it } from "vitest";

import { createKeywordExtractor } from "../src/index.js";
import { parsePythonNumber } from "./helpers/python-output.js";
import { hasPythonReference, pythonPath } from "./helpers/python-reference.js";

describe("seqm parity examples", () => {
  it("matches upstream YAKE examples for representative pairs", () => {
    const extractor = createKeywordExtractor({ dedupFunc: "seqm" });

    expect(extractor.seqm("learning deep", "deep learning")).toBe(0);
    expect(extractor.seqm("machine learning", "machine learning")).toBe(1);
    expect(extractor.seqm("agent swarms", "agents")).toBeCloseTo(0.40636363636363637, 14);
    expect(extractor.seqm("google cloud platform", "cloud platform")).toBe(0);
    expect(extractor.seqm("cooperative context aware", "context aware")).toBeCloseTo(0.6666666666666666, 14);
  });

  it.skipIf(!hasPythonReference)("compares seqm, levs and Jaro with upstream on candidate pairs", () => {
    const extractor = createKeywordExtractor({ dedupFunc: "seqm" });
    const pairs = buildSeqmPairs();
    const methods = ["seqm", "levs", "jaro"] as const;
    const script = [
      "import json, os, sys",
      "sys.path.insert(0, os.environ.get('YAKET_PYTHONPATH', '/tmp/yake'))",
      "import yake",
      "pairs = json.loads(os.environ['YAKET_SEQM_PAIRS'])",
      "extractor = yake.KeywordExtractor(dedup_func='seqm')",
      "for left, right in pairs:",
      "    for method in (extractor.seqm, extractor.levs, extractor.jaro):",
      "        print(json.dumps(method(left, right)))",
    ].join("\n");

    const execution = spawnSync("python3", ["-c", script], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        YAKET_PYTHONPATH: pythonPath,
        YAKET_SEQM_PAIRS: JSON.stringify(pairs),
      },
      encoding: "utf8",
    });

    if (execution.status !== 0) {
      throw new Error(execution.stderr || "Python similarity parity run failed");
    }

    const pythonScores = execution.stdout.trim().split("\n").filter(Boolean).map((line) => parsePythonNumber(line));
    expect(pythonScores).toHaveLength(pairs.length * methods.length);

    let index = 0;
    for (const [left, right] of pairs) {
      const lengths = [[...left].length, [...right].length];
      for (const method of methods) {
        const actual = extractor[method](left, right);
        const expected = pythonScores[index++]!;
        // Python shortcuts very different lengths to zero. Yaket keeps the
        // exact distance, tested against a full matrix in similarity-unicode.
        if (method === "levs" && Math.min(...lengths) / Math.max(...lengths) < 0.3) {
          expect(expected).toBe(0);
          expect(actual).toBeLessThan(0.3);
        } else {
          expect(actual, `${method}(${left}, ${right})`).toBeCloseTo(expected, 14);
        }
      }
    }
  });
});

function buildSeqmPairs(): Array<[string, string]> {
  const seedPairs: Array<[string, string]> = [
    ["a", "b"],
    ["axbc", "aybc"],
    ["jeremie miller", "miller"],
    ["google cloud platform", "cloud platform"],
    ["vertical ai", "enterprise ai"],
    ["你好……再见", "你好世界"],
    ["emoji 🙂 launcher", "emoji launcher"],
    ["🙂", "a"],
    ["a🙂", "a🚀"],
    ["𐐀𐐁", "𐐀𐐂"],
    ["abcxxx", "bcaxxx"],
  ];
  const fragments = [
    "agent", "agents", "swarm", "swarms", "platform", "platforms", "cloud", "google", "kaggle",
    "learning", "machine", "data", "science", "vertical", "enterprise", "🙂", "你好", "مرحبا",
  ];

  for (let index = 0; index < fragments.length - 2; index += 1) {
    seedPairs.push([
      `${fragments[index]} ${fragments[index + 1]} ${fragments[index + 2]}`,
      `${fragments[index + 1]} ${fragments[index + 2]}`,
    ]);
    seedPairs.push([
      `${fragments[index]}-${fragments[index + 1]}`,
      `${fragments[index]} ${fragments[index + 1]}`,
    ]);
  }

  return seedPairs;
}
