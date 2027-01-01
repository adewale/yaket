import { defineConfig } from "vitest/config";
import { BaseSequencer, type TestSpecification } from "vitest/node";

// Run the dynamic import before static imports can abort collection or
// exhaust Stryker's timeout. Keep Vitest's normal order for the other files.
class EntryPointFirst extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    const sorted = await super.sort(files);
    const index = sorted.findIndex((file) => file.moduleId.endsWith("/module-load.test.ts"));
    if (index > 0) sorted.unshift(...sorted.splice(index, 1));
    return sorted;
  }
}

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    sequence: { sequencer: EntryPointFirst },
  },
});
