import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

// Catch import failures before collection aborts, then check small Jaro
// examples before a larger input can make a broken mutant time out.
function priority(file: TestSpecification): number {
  if (file.moduleId.endsWith("/module-load.test.ts")) return 0;
  if (file.moduleId.endsWith("/jaro.test.ts")) return 1;
  return 2;
}

class RegressionChecksFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const sorted = await super.sort(files);
    return sorted.sort((a, b) => priority(a) - priority(b));
  }
}

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    sequence: { sequencer: RegressionChecksFirst },
  },
});
