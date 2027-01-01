import { expect, it } from "vitest";

// Keep the entry point out of this file's static imports. During mutation
// testing, a top-level exception can abort collection before Vitest registers
// a test. Importing here makes that exception an ordinary test failure.
it("loads the public entry point and initializes the default similarity cache", async () => {
  const { getSimilarityCacheStats } = await import("../src/index.js");
  expect(getSimilarityCacheStats()).toEqual({ distance: 0, ratio: 0, sequence: 0, jaro: 0 });
});
