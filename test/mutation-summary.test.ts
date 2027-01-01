import { describe, expect, it } from "vitest";

import { mutationSummary } from "../scripts/mutation-summary.js";

const file = (...statuses: string[]) => ({ mutants: statuses.map((status) => ({ status })) });

describe("mutation score summary", () => {
  it("counts timeouts only in Stryker's score and weights totals by valid mutants", () => {
    const summary = mutationSummary({
      files: {
        "src/a.ts": file("Killed", "Timeout", "NoCoverage", "Ignored", "Pending", "RuntimeError", "CompileError"),
        "src/b.ts": file("Survived"),
      },
    });

    expect(summary).toContain("| src/a.ts | 3 | 1 | 1 | 0 | 33.33% | 66.67% |");
    expect(summary).toContain("| src/b.ts | 1 | 0 | 0 | 0 | 0.00% | 0.00% |");
    expect(summary).toContain("| All files | 4 | 1 | 1 | 0 | 25.00% | 50.00% |");
  });

  it("separates Vitest timeouts reported by Stryker as kills from assertion failures", () => {
    const mutants = [
      { status: "Killed", statusReason: "Test timed out in 5000ms.\nIf this is a long-running test..." },
      { status: "Killed", statusReason: "expected 'timeout' to equal 'success'" },
      { status: "Timeout" },
    ];
    const summary = mutationSummary({ files: { "src/a.ts": { mutants } } });
    expect(summary).toContain("| All files | 3 | 1 | 1 | 1 | 33.33% | 100.00% |");
  });

  it("distinguishes no valid mutants from a zero score", () => {
    const summary = mutationSummary({ files: { "src/empty.ts": file("Ignored") } });
    expect(summary).toContain("| All files | 0 | 0 | 0 | 0 | N/A | N/A |");
  });
});
