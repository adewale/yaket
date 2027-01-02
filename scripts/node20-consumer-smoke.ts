// Independent minimum-runtime guard: newer development typings must not admit
// Node-only APIs that the supported Node 20 runtime cannot provide.
// Run after build. Registry access is intentional in this package/consumer check.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

assert.match(process.versions.node, /^20\./, "smoke:node20 must run on Node 20; use npm exec --package=node@20 -- npm run smoke:node20");
const root = process.cwd();
const temporary = mkdtempSync(join(tmpdir(), "yaket-node20-consumer-"));

function node(args: string[], cwd = temporary) {
  return spawnSync(process.execPath, args, { cwd, encoding: "utf8", maxBuffer: 10 * 1024 * 1024, timeout: 120_000 });
}

function npm(args: string[], cwd = temporary): string {
  const executable = process.env["npm_execpath"];
  const result = executable
    ? node([executable, ...args], cwd)
    : spawnSync("npm", args, { cwd, encoding: "utf8", timeout: 120_000 });
  assert.equal(result.status, 0, `${result.error?.message ?? ""}\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
}

function compile(args: string[]) {
  return node([join(temporary, "node_modules/typescript/bin/tsc"), ...args]);
}

try {
  const [packed] = JSON.parse(npm(["pack", "--ignore-scripts", "--json", "--pack-destination", temporary], root)) as Array<{ filename: string }>;
  assert.ok(packed?.filename, "npm pack must produce a tarball");
  writeFileSync(join(temporary, "package.json"), JSON.stringify({ private: true, type: "module" }));
  npm(["install", "--ignore-scripts", "--no-audit", "--no-fund", join(temporary, packed.filename), "typescript@5.9.3", "@types/node@20.19.43"]);

  const typeRoots = join(temporary, "node_modules/@types");
  const flags = ["--strict", "--skipLibCheck", "false", "--target", "ES2022", "--module", "NodeNext", "--types", "node", "--typeRoots", typeRoots];
  // Negative control proves that the root project's newer ambient Node types
  // cannot leak into this check. globSync was introduced in Node 22.
  writeFileSync(join(temporary, "unsupported.mts"), 'import { globSync } from "node:fs"; void globSync;\n');
  const unsupported = compile([...flags, "--noEmit", "unsupported.mts"]);
  assert.notEqual(unsupported.status, 0, "the Node 20 guard must reject Node 22's globSync");
  assert.match(unsupported.stdout, /TS2305.*globSync/);

  const sourceConfig = join(temporary, "source.json");
  writeFileSync(sourceConfig, JSON.stringify({
    extends: join(root, "tsconfig.json"),
    compilerOptions: { noEmit: true, typeRoots: [typeRoots], types: ["node"], skipLibCheck: false },
    include: [join(root, "src/**/*.ts")],
    exclude: [join(root, "node_modules"), join(root, "dist")],
  }));
  const source = compile(["-p", sourceConfig]);
  assert.equal(source.status, 0, `${source.stdout}\n${source.stderr}`);

  writeFileSync(join(temporary, "consumer.mts"), `
import assert from "node:assert/strict";
import { extract, extractKeywordDetails, type KeywordResult } from "@ade_oshineye/yaket";
import { extract as browserExtract } from "@ade_oshineye/yaket/browser";
import { extract as workerExtract } from "@ade_oshineye/yaket/worker";
const text = "Google is acquiring data science community Kaggle.";
const options = { language: "en", n: 3, top: 5 };
const results: [string, number][] = extract(text, options);
const details: KeywordResult[] = extractKeywordDetails(text, options);
assert.equal(results[0]![0], "science community Kaggle");
assert.deepEqual(details.map(({ keyword, score }) => [keyword, score]), results);
assert.deepEqual(browserExtract(text, options), results);
assert.deepEqual(workerExtract(text, options), results);
`);
  const consumer = compile([...flags, "--outDir", "out", "consumer.mts"]);
  assert.equal(consumer.status, 0, `${consumer.stdout}\n${consumer.stderr}`);
  const runtime = node([join(temporary, "out/consumer.mjs")]);
  assert.equal(runtime.status, 0, `${runtime.stdout}\n${runtime.stderr}`);
  const packageVersion = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;
  console.log(`Node 20 source/types guard and packed consumer passed (${packageVersion}, runtime ${process.version}).`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
