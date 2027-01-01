import { describe, expect, it } from "vitest";

import { extractKeywords } from "../src/index.js";
import { multilingualCases } from "./fixtures/multilingual.js";

describe("frozen multilingual rankings", () => {
  it.each(multilingualCases)("matches the full Python ranking for $name", ({ language, top, text, expected }) => {
    const ranked = extractKeywords(text, { language, n: 3, top }).map(([keyword]) => keyword);
    expect(expected).toHaveLength(top);
    expect(ranked).toEqual(expected);
  });
});
