import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/cli.test.ts"],
    coverage: {
      enabled: true,
      provider: "v8",
      include: ["src/cli.ts"],
      reporter: ["text", "json-summary"],
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100,
      },
    },
  },
});
