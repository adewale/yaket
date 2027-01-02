import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { release, type Run } from "../scripts/release-plan.js";

const commit = "a".repeat(40);
const tag = "v1.2.3";
const integrity = "sha512-package";
function fixture(version = "1.2.3") {
  const tag = `v${version}`;
  const state = {
    local: "", published: "", remote: false, github: false, uploads: 0, lostReply: false, failed: "",
    commit, commands: [] as string[],
  };
  const run: Run = (cmd, args, options = {}) => {
    const key = [cmd, ...args].join(" ");
    state.commands.push(key);
    if (state.failed === args[0]) throw new Error("interrupted");
    if (cmd === "npm") expect(options.cwd).toBe("/isolated/tree");
    if (key === "git branch --show-current") return "main";
    if (key === "git rev-parse HEAD" || key === "git rev-parse origin/main") return commit;
    if (key === `git tag --list ${tag}`) return state.local;
    if (key.startsWith("git tag -a")) {
      expect(args).toContain(commit);
      state.local = tag;
    }
    if (key.includes("^{commit}")) return state.commit;
    if (key.startsWith("git rev-parse refs/tags/")) return "tagObject";
    if (key.startsWith("npm pack")) return JSON.stringify([{ integrity, filename: "bundle.tgz", version }]);
    if (key.startsWith("npm view")) return state.published || null;
    if (key.startsWith("npm publish")) {
      expect(args).toContain("bundle.tgz");
      expect(state.published).toBe("");
      state.published = integrity;
      state.uploads++;
      if (state.lostReply) throw new Error("lost reply");
    }
    if (key.startsWith("git push")) {
      expect(key).toBe(`git push origin tagObject:refs/tags/${tag}`);
      expect(state.published).toBe(integrity);
      state.remote = true;
    }
    if (key.startsWith("gh release view")) return state.github ? tag : null;
    if (key.startsWith("gh release create")) {
      expect(state.github).toBe(false);
      expect(state.remote).toBe(true);
      state.github = true;
    }
    return "";
  };
  function launch(resume = false) {
    release(version, resume, "/isolated/tree", run, () => "@ade_oshineye/yaket");
  }
  return { state, launch };
}

describe("manual npm-first release (no external commands)", () => {
  it("recovers before upload, after a lost registry reply, and after tag or GitHub interruptions", async () => {
    await fc.assert(fc.property(fc.array(fc.constantFrom("publish", "lost", "push", "release", "view"), { minLength: 1, maxLength: 8 }), (failures) => {
      const { state, launch } = fixture();
      for (const fail of failures) {
        state.failed = fail;
        state.lostReply = fail === "lost";
        try {
          launch(!!state.local);
        } catch (err) {
          expect((err as Error).message).toMatch(/^(interrupted|lost reply)$/);
        }
        expect(!state.github || state.remote).toBe(true);
        expect(!state.remote || state.published === integrity).toBe(true);
      }
      state.failed = "";
      state.lostReply = false;
      launch(true);
      launch(true);
      expect(state.github).toBe(true);
      expect(state.uploads).toBe(1);
      expect(state.commands).toContain("git worktree add --detach /isolated/tree " + commit);
    }));
  });
  it("stops on a pre-existing tag, mismatched tag or mismatched npm artifact", () => {
    const { state, launch } = fixture();
    state.local = tag;
    expect(() => launch()).toThrow(/already exists/);
    state.commit = "other";
    expect(() => launch(true)).toThrow(/commit/);
    state.commit = commit;
    state.published = "wrong";
    expect(() => launch(true)).toThrow(/integrity/);
    expect(state.remote).toBe(false);
    expect(state.uploads).toBe(0);
  });
  it("inspects an existing registry version before attempting to publish from a fresh checkout", () => {
    const { state, launch } = fixture();
    state.published = "other";
    expect(() => launch()).toThrow(/integrity/);
    expect(state.remote).toBe(false);
    expect(state.uploads).toBe(0);
  });
  it("does not infer registry absence from a network error", () => {
    const { state, launch } = fixture();
    state.local = tag;
    state.failed = "view";
    expect(() => launch(true)).toThrow("interrupted");
    expect(state.uploads).toBe(0);
    expect(state.remote).toBe(false);
    expect(state.commands.at(-1)).toMatch(/worktree remove/);
  });

  it("keeps prereleases off the latest npm tag and marks the GitHub release", () => {
    const stable = fixture();
    stable.launch();
    expect(stable.state.commands.join("\n")).not.toMatch(/--tag next|--prerelease/);
    const beta = fixture("1.3.0-beta.1");
    beta.launch();
    expect(beta.state.commands).toContain("npm publish bundle.tgz --access public --tag next");
    expect(beta.state.commands).toContain("gh release create v1.3.0-beta.1 --generate-notes --verify-tag --prerelease");
  });
});
