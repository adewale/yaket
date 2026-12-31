// Observe the real release planner with the external services replaced.
// Model an accepted upload whose reply is lost, then an explicit resume.
import { release, type Run } from "../../scripts/release-plan.js";

let tag = "";
let uploaded: string | null = null;
const integrity = "sha512-test";
const commit = "a".repeat(40);
const replyLost = new Error("lost response");

function observe(action: string | null, phase: string, fields = {}): void {
  process.stdout.write(JSON.stringify({ action, state: { phase, ...fields } }) + "\n");
}

const run: Run = (cmd, args, options) => {
  const key = [cmd, ...args].join(" ");
  if (key === "git branch --show-current") return "main";
  if (key.startsWith("git rev-parse")) return commit;
  if (key.startsWith("git tag --list")) return tag;
  if (key.startsWith("git worktree add")) observe("CheckTag", "pack");
  if (key.startsWith("npm pack")) {
    observe("Pack", tag ? "inspect" : "tag", { artifact: options?.cwd === "/snapshot" ? "match" : "other" });
    return JSON.stringify([{ version: "1.2.3", integrity, filename: "bundle.tgz" }]);
  }
  if (key.startsWith("git tag -a")) {
    tag = args[2]!;
    observe("Tag", "inspect", { localTag: args.includes(commit) ? "match" : "other" });
  }
  if (key.startsWith("npm view")) {
    observe("Inspect", uploaded ? "push" : "publish");
    return uploaded;
  }
  if (key.startsWith("npm publish")) {
    uploaded = integrity;
    observe("Publish", "awaitAck", { registry: args.includes("bundle.tgz") ? "match" : "other" });
    throw replyLost;
  }
  if (key.startsWith("git push")) observe("PushTag", "github", { remoteTag: true });
  if (key.startsWith("gh release view")) return null;
  if (key.startsWith("gh release create")) observe("CreateRelease", "created", { github: true });
  return "";
};
const launch = (resume: boolean) => release("1.2.3", resume, "/snapshot", run, () => "@ade_oshineye/yaket");
observe(null, "checkTag", { localTag: "absent", registry: "absent" });
try {
  launch(false);
  throw new Error("Expected lost reply");
} catch (error) {
  if (error !== replyLost) throw error;
  observe("Fail", "failed");
}
observe("Resume", "checkTag");
launch(true);
observe("Finish", "released");
