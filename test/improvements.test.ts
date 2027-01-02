import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { benchmarkPython } from "../scripts/python-yake.js";
import { DataCore, extractKeywordDetails, extractKeywords, supportedLanguages, type KeywordScore } from "../src/index.js";
import { improvedStopwordProvider } from "../src/stopwords.js";
import { improvements } from "./fixtures/improvements.js";
import { hasPythonReference } from "./helpers/python-reference.js";

const names = (keywords: KeywordScore[]) => keywords.map(([keyword]) => keyword);
const docs = readFileSync(join(process.cwd(), "docs", "improvements.md"), "utf8");
const sections = new Map(docs.split(/^## /mu).slice(1).map((section) => [section.slice(0, section.indexOf("\n")), section]));

describe("improvements over Python YAKE", () => {
  it.each(improvements)("$title: $text", ({ text, options, python, improved }) => {
    expect(names(extractKeywords(text, options))).toEqual(python);
    expect(names(extractKeywords(text, { ...options, improvements: false }))).toEqual(python);
    expect(names(extractKeywords(text, { ...options, improvements: true }))).toEqual(improved);
  });

  it.each(improvements)("documents $title: $text", ({ title, text, python, improved }) => {
    const list = (keywords: string[]) => keywords.length === 0 ? "nothing" : keywords.map((keyword) => `\`${keyword}\``).join(", ");
    const section = sections.get(title) ?? "";
    // A code span cannot hold a blank line, so the docs describe it.
    expect(section).toContain(text.replace("\n\n", "`, a blank line, then `"));
    expect(section).toContain(`- Python: ${list(python)}\n`);
    expect(section).toContain(`- Improved: ${list(improved)}\n`);
  });

  it("documents no section without an example", () => {
    expect([...sections.keys()]).toEqual([...new Set(improvements.map(({ title }) => title)), "Not covered"]);
  });

  it.skipIf(!hasPythonReference)("quotes the output of Python YAKE", () => {
    const results = benchmarkPython(improvements.map(({ text, options }) => ({ text, ...options })));
    expect(results.map(({ keywords }) => names(keywords))).toEqual(improvements.map(({ python }) => python));
  });

  it("keeps links and addresses whole without swallowing the punctuation around them", () => {
    const text = "See https://x.org/a_(b)?c=d, www.foo.com/bar. Or joe.b+c@mail.example.com; not a@b.";
    expect(new DataCore(text, new Set(), { improvements: true }).sentencesStr).toEqual([
      ["See", "https://x.org/a_(b)?c=d", ",", "www.foo.com/bar", "."],
      ["Or", "joe.b+c@mail.example.com", ";", "not", "a", "@", "b", "."],
    ]);
  });

  it("treats curly contractions as the stopwords they are, in any case", () => {
    const text = "WE’RE OPEN on Sunday. DON’T MISS the sale.";
    const keywords = extractKeywordDetails(text, { improvements: true }).map(({ normalizedKeyword }) => normalizedKeyword);
    expect(keywords).toContain("open on sunday");
    expect(keywords.filter((keyword) => keyword.includes("’"))).toEqual([]);
  });

  it("reads each bundled list without stray spaces and with its real letters", () => {
    expect(improvedStopwordProvider.load("lt")).toContain("daugiau");
    expect([...improvedStopwordProvider.load("lt")]).toEqual(expect.arrayContaining(["turėjo", "mažiau", "ačiū"]));
    expect([...improvedStopwordProvider.load("sk")]).toEqual(expect.arrayContaining(["ktorý", "keď", "môj"]));
    for (const language of supportedLanguages) {
      const words = [...improvedStopwordProvider.load(language)];
      expect(words.length).toBeGreaterThan(0);
      expect(words, language).toEqual(words.map((word) => word.trim()).filter(Boolean));
    }
  });
});
