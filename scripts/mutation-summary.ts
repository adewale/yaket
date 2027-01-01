import { appendFileSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

type Mutant = { status: string; statusReason?: string };
type Report = { files: Record<string, { mutants: Mutant[] }> };

function row(name: string, mutants: Mutant[]): string {
  const count = (status: string) => mutants.filter((mutant) => mutant.status === status).length;
  const killed = count("Killed");
  const timeouts = count("Timeout");
  // Stryker classifies a timeout raised inside Vitest as a failed test.
  const testTimeouts = mutants.filter(({ status, statusReason }) =>
    status === "Killed" && statusReason?.startsWith("Test timed out in ")
  ).length;
  const direct = killed - testTimeouts;
  // Both scores use Stryker's denominator, excluding errors, ignored and pending mutants.
  const valid = killed + timeouts + count("Survived") + count("NoCoverage");
  const score = (detected: number) => valid === 0 ? "N/A" : `${(100 * detected / valid).toFixed(2)}%`;
  return `| ${name} | ${valid} | ${direct} | ${timeouts} | ${testTimeouts} | ${score(direct)} | ${score(killed + timeouts)} |`;
}

export function mutationSummary({ files }: Report): string {
  return [
    "## Mutation scores",
    "",
    "| File | Valid | Direct kills | Stryker timeouts | Vitest timeouts | Killed only | Stryker (with timeouts) |",
    "|---|---:|---:|---:|---:|---:|---:|",
    row("All files", Object.values(files).flatMap((file) => file.mutants)),
    ...Object.entries(files).map(([name, file]) => row(name, file.mutants)),
    "",
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = JSON.parse(readFileSync("reports/mutation/mutation.json", "utf8")) as Report;
  const summary = mutationSummary(report);
  process.stdout.write(summary);
  const destination = process.env["GITHUB_STEP_SUMMARY"];
  if (destination) appendFileSync(destination, summary);
}
