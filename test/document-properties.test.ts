import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  extractFromDocument, extractFromDocuments, extractFromDocumentStream,
  serializeDocumentKeywordResult, type InputDocument,
} from "../src/index.js";

function* stopwords() {
  yield "hidden";
}

async function* asStream(items: InputDocument[]) {
  yield* items;
}

describe("document pipeline invariants", () => {
  it("extracts each yielded value before the producer reuses its object", () => {
    const doc = { id: "a", body: "alpha" };
    function* reused() {
      yield doc;
      doc.id = "b";
      doc.body = "beta";
      yield doc;
    }
    expect(extractFromDocuments(reused()).map((d) => [d.id, d.keywords[0]?.keyword]))
      .toEqual([["a", "alpha"], ["b", "beta"]]);
  });

  it("preserves field boundaries and one-shot stopwords across languages in every API", async () => {
    const body = fc.constantFrom("search indexing", "маршрут города", "مراجعة العمل", "数据分析 计算系统");
    await fc.assert(fc.asyncProperty(fc.array(body, { minLength: 2, maxLength: 6 }), async (bodies) => {
      const docs = bodies.map((text, i) => ({
        id: String(i), title: "Cloudflare Workers", body: text + " hidden", language: i % 2 ? "de" : "en",
      }));
      const options = () => ({ n: 2, top: 20, dedupLim: 1, stopwords: stopwords() });
      const expected = docs.map((doc) => extractFromDocument(doc, options()));
      for (const [i, result] of expected.entries()) {
        expect(result.keywords.map((entry) => entry.keyword).sort()).toEqual([
          "Cloudflare", "Workers", "Cloudflare Workers", ...bodies[i]!.split(" "), bodies[i]!,
        ].sort());
        for (const k of result.keywords) expect(k.sentenceIds).toEqual([docs[i]!.title.includes(k.keyword) ? 0 : 1]);
      }
      expect(extractFromDocuments(docs, options())).toEqual(expected);
      const streamed = [];
      for await (const item of extractFromDocumentStream(asStream(docs), options())) streamed.push(item);
      expect(streamed).toEqual(expected);
    }), { numRuns: 24 });
  });

  it("serializes equivalent metadata identically even with distinct keys that collate equally", () => {
    const entries = [["é", 1], ["e\u0301", 2]];
    const result = (data: typeof entries) => serializeDocumentKeywordResult({
      id: "a", language: "en", keywords: [], metadata: Object.fromEntries(data),
    });
    expect(result(entries)).toBe(result([...entries].reverse()));
  });
});
