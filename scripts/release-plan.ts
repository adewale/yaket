import { readFileSync } from "node:fs";
import { join } from "node:path";

interface Options {
  cwd?: string;
  tolerate?: "npm404" | "missingGh" | "missingRelease";
  live?: boolean;
}
export type Run = (command: string, args: string[], options?: Options) => string | null;

function checkMetadata(tree: string, version: string): string {
  const read = (name: string) => readFileSync(join(tree, name), "utf8");
  const pkg = JSON.parse(read("package.json"));
  const lock = JSON.parse(read("package-lock.json"));
  if (pkg.version !== version || lock.version !== version || lock.packages[""].version !== version) {
    throw new Error("Package and lockfile versions must match the release");
  }
  if (!read("CHANGELOG.md").split("\n").some(line => line.startsWith(`## ${version} - `) && / - \d{4}-\d{2}-\d{2}\s*$/.test(line))) {
    throw new Error(`CHANGELOG.md must contain a dated heading for ${version}`);
  }
  return pkg.name;
}

/** Run only with an isolated temporary directory for tree. No writes to main. */
export function release(version: string, resume: boolean, tree: string, run: Run, metadata = checkMetadata): void {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) throw new Error("Invalid release version");
  const prerelease = version.includes("-");
  const tag = `v${version}`;
  const ref = `refs/tags/${tag}`;
  const git = (...args: string[]) => run("git", args)!;
  git("diff", "--quiet");
  git("diff", "--cached", "--quiet");
  git("fetch", "origin", "main", "--tags");
  const commit = git("rev-parse", "HEAD");
  const exists = git("tag", "--list", tag) === tag;
  if (!resume) {
    if (exists) throw new Error(`Tag ${tag} already exists. Inspect it before using --resume.`);
    if (git("branch", "--show-current") !== "main" || commit !== git("rev-parse", "origin/main")) {
      throw new Error("Start a release on main at origin/main");
    }
  } else {
    if (!exists) throw new Error(`Cannot resume without ${tag}`);
    git("merge-base", "--is-ancestor", commit, "origin/main");
  }

  const checkedTag = () => {
    const object = git("rev-parse", ref);
    if (git("rev-parse", `${object}^{commit}`) !== commit) throw new Error(`${tag} must point at the checked-out commit`);
    return object;
  };
  const previous = resume ? checkedTag() : null;
  git("worktree", "add", "--detach", tree, commit);
  try {
    const name = metadata(tree, version);
    const cwd = { cwd: tree };
    run("npm", ["ci"], { ...cwd, live: true });
    run("npm", ["run", "verify"], { ...cwd, live: true });
    git("-C", tree, "diff", "--quiet", commit);
    // verify has already built dist. Publish precisely the archive we compared.
    const [pack] = JSON.parse(run("npm", ["pack", "--json", "--ignore-scripts"], cwd)!);
    if (pack?.version !== version || !pack.integrity || !pack.filename) throw new Error("Invalid packed release");
    if (!previous) git("tag", "-a", tag, commit, "-m", `Release Yaket ${version}`);
    const object = previous ?? checkedTag();
    const published = run("npm", ["view", `${name}@${version}`, "dist.integrity", "--prefer-online"], {
      ...cwd, tolerate: "npm404",
    });
    if (published === null) {
      run("npm", ["publish", pack.filename, "--access", "public", ...(prerelease ? ["--tag", "next"] : [])], { ...cwd, live: true });
    } else if (published !== pack.integrity) {
      throw new Error("Published npm integrity differs from this build. Stop and investigate.");
    }
    // Push the checked object, even if another process has moved HEAD or the tag.
    git("push", "origin", `${object}:${ref}`);
    if (run("gh", ["--version"], { tolerate: "missingGh" }) === null) {
      process.stderr.write(`gh unavailable. Create the GitHub release for ${tag} manually.\n`);
    } else if (!resume || run("gh", ["release", "view", tag, "--json", "tagName", "--jq", ".tagName"], { tolerate: "missingRelease" }) !== tag) {
      run("gh", ["release", "create", tag, "--generate-notes", "--verify-tag", ...(prerelease ? ["--prerelease"] : [])], { live: true });
    }
  } finally {
    git("worktree", "remove", "--force", tree);
  }
}
