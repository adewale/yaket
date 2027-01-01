import { spawnSync } from "node:child_process";
import { mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { release, type Run } from "./release-plan.js";

const run: Run = (cmd, args, options = {}) => {
  process.stderr.write(`$ ${cmd} ${args.join(" ")}\n`);
  const result = spawnSync(cmd, args, {
    cwd: options.cwd, encoding: "utf8", stdio: options.live ? "inherit" : "pipe", shell: false,
  });
  if (result.status === 0) return result.stdout?.trim() ?? "";
  if (options.tolerate === "missingGh" && (result.error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") return null;
  if (options.tolerate === "missingRelease" && /release not found/i.test(result.stderr)) return null;
  if (options.tolerate === "npm404" && /^npm (?:error|ERR!) code E404\s*$/m.test(result.stderr)) return null;
  throw new Error(`${cmd} ${args.join(" ")} failed. ${result.error?.message ?? result.stderr ?? result.status}`);
};

const [version, flag, ...extra] = process.argv.slice(2);
if (!version || (flag !== undefined && flag !== "--resume") || extra.length) {
  throw new Error("Usage: npm run release:manual -- X.Y.Z [--resume]");
}
const parent = mkdtempSync(join(tmpdir(), "yaket-release-"));
try {
  release(version, flag === "--resume", join(parent, "tree"), run);
} finally {
  rmdirSync(parent);
}
