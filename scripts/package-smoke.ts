// Post-build smoke test of the built package: dist entrypoints, the exports
// map, and the CLI. Run it after `npm run build` (`npm run verify` does).
//
// This used to be a vitest test that ran a full `tsc` build inside the test,
// which regularly exceeded vitest's default 5s timeout under CPU load. As a
// separate step it tests the dist that was actually built, with no timeout
// coupling.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmdirSync, symlinkSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const dist = (file: string): string => join(root, "dist", file);

function runCli(...args: string[]) {
  return spawnSync(process.execPath, [dist("cli.js"), ...args], { cwd: root, encoding: "utf8" });
}

// Inspect the actual npm file list. A checkout also contains unshipped files,
// so checking the filesystem alone would miss broken source map references.
function checkPackedSources(): void {
  const npm = process.env["npm_execpath"];
  const args = ["pack", "--ignore-scripts", "--dry-run", "--json"];
  const result = spawnSync(npm ? process.execPath : "npm", npm ? [npm, ...args] : args, { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const [manifest] = JSON.parse(result.stdout) as Array<{ files: Array<{ path: string }> }>;
  const paths = new Set(manifest!.files.map((file) => file.path));
  assert(paths.has("dist/index.js") && paths.has("dist/index.d.ts"), "entry points must be packed");
  for (const file of paths) {
    if (!file.endsWith(".map")) continue;
    const map = JSON.parse(readFileSync(file, "utf8")) as { sources: string[]; sourcesContent?: string[] };
    for (const [index, source] of map.sources.entries()) {
      const referenced = posix.join(posix.dirname(file), source);
      assert(map.sourcesContent?.[index] != null || paths.has(referenced), `${file} references missing ${referenced}`);
    }
  }
}

async function main(): Promise<void> {
  for (const file of ["index.js", "cli.js"]) {
    assert.ok(existsSync(dist(file)), `dist/${file} is missing; run npm run build first`);
  }

  checkPackedSources();
  const pkg = await import(pathToFileURL(dist("index.js")).href);
  assert.equal(typeof pkg.extractKeywords, "function", "dist/index.js must export extractKeywords");
  assert.equal(typeof pkg.TextHighlighter, "function", "dist/index.js must export TextHighlighter");

  const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    exports: Record<string, { types: string; import: string }>;
  };
  for (const entry of [".", "./browser", "./worker"]) {
    const target = packageJson.exports[entry];
    assert.ok(target, `package.json exports is missing "${entry}"`);
    assert.ok(existsSync(join(root, target.import)), `exports["${entry}"].import points at missing ${target.import}`);
    assert.ok(existsSync(join(root, target.types)), `exports["${entry}"].types points at missing ${target.types}`);
  }

  const help = runCli("--help");
  assert.equal(help.status, 0, `yaket --help exited ${help.status}: ${help.stderr}`);
  assert.match(help.stdout, /Usage: yaket/);

  // npm installs Unix commands as symlinks. Node resolves the module path
  // but leaves the link in argv[1], unlike a direct dist/cli.js invocation.
  if (process.platform !== "win32") {
    const bin = mkdtempSync(join(tmpdir(), "yaket bin "));
    const link = join(bin, "yaket");
    try {
      symlinkSync(dist("cli.js"), link);
      const installed = spawnSync(process.execPath, [link, "--help"], { encoding: "utf8" });
      assert.equal(installed.status, 0, installed.stderr);
      assert.equal(installed.stdout, help.stdout, "installed symlink must invoke the CLI");
    } finally {
      if (existsSync(link)) unlinkSync(link);
      rmdirSync(bin);
    }
  }

  const text = runCli("--text-input", "Cloudflare Workers execute close to users.", "--top", "3");
  assert.equal(text.status, 0, `yaket --text-input exited ${text.status}: ${text.stderr}`);
  assert.equal(text.stdout.trim().split("\n").length, 3, `expected 3 keywords, got:\n${text.stdout}`);

  const verbose = runCli("--text-input", "Cloudflare Workers execute close to users.", "--top", "2", "--verbose");
  assert.equal(verbose.status, 0, `yaket --verbose exited ${verbose.status}: ${verbose.stderr}`);
  assert.equal((JSON.parse(verbose.stdout) as unknown[]).length, 2);

  const missing = runCli("--input-file", "missing.txt");
  assert.notEqual(missing.status, 0, "yaket must fail on a missing input file");
  assert.match(missing.stderr, /failed to read input file/);

  process.stdout.write("package smoke: ok\n");
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
  process.exit(1);
});
