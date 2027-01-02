import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  extractFromDocument, extractFromDocuments, extractFromDocumentStream,
  extractKeywordDetails, estimateSerializedBytes, serializeDocumentKeywordResult,
  serializeDocumentKeywordResults, type DocumentExtractionOptions, type InputDocument,
} from "../src/index.js";

function* stopwords() {
  yield "hidden";
}

async function* asStream(items: InputDocument[]) {
  yield* items;
}

describe("document pipeline invariants", () => {
  it("snapshots inherited getters, strategies, and bound document hooks in every API", async () => {
    class Options implements DocumentExtractionOptions {
      marker = "source";
      get top() { return 1; }
      get n() { return 1; }
      get language() { return "de"; }
      get includeTitleInText() { return false; }
      get stopwords() { return ["hidden"]; }
      get candidateFilter() { return (candidate: { keyword: string }) => candidate.keyword !== "alpha"; }
      beforeExtractText(text: string) {
        expect(this.marker).toBe("source");
        return text;
      }
      afterExtractKeywords(keywords: ReturnType<typeof extractKeywordDetails>) {
        expect(this.marker).toBe("source");
        return keywords;
      }
    }
    const options = new Options();
    const doc = { id: "a", title: "ignoredtitle", body: "alpha hidden beta", language: "en" };
    const expected = { id: "a", title: "ignoredtitle", language: "de", keywords: extractKeywordDetails(doc.body, options) };
    expect(expected.keywords.map((entry) => entry.keyword)).toEqual(["beta"]);
    expect(extractFromDocument(doc, options)).toEqual(expected);
    expect(extractFromDocuments([doc], options)).toEqual([expected]);
    const streamed = [];
    for await (const item of extractFromDocumentStream(asStream([doc]), options)) streamed.push(item);
    expect(streamed).toEqual([expected]);
  });

  it.each(["lan", "dedup_lim", "dedup_func", "windowsSize", "window_size"])("rejects inherited removed option %s in every document API", async (key) => {
    const options = Object.create({ [key]: "legacy" }) as DocumentExtractionOptions;
    const doc = { id: "a", body: "alpha beta" };
    expect(() => extractFromDocument(doc, options)).toThrow(key);
    expect(() => extractFromDocuments([doc], options)).toThrow(key);
    await expect(extractFromDocumentStream(asStream([doc]), options).next()).rejects.toThrow(key);
  });

  it("preserves JSON metadata semantics before sorting, including toJSON results", () => {
    class Metadata {
      toJSON(key: string) {
        expect(key).toBe("custom");
        return { z: 2, a: 1 };
      }
    }
    const metadata = {
      date: new Date("2026-01-01T00:00:00Z"), custom: new Metadata(),
      number: Object(7), boolean: Object(false), string: Object("text"),
      omitted: undefined, array: [undefined, NaN, Infinity],
    };
    const result = { id: "a", language: "en", keywords: [], metadata };
    const serialized = serializeDocumentKeywordResult(result);
    expect(JSON.parse(serialized)).toEqual(JSON.parse(JSON.stringify(result)));
    expect(JSON.parse(serialized).metadata.date).toBe("2026-01-01T00:00:00.000Z");
    expect(serialized).toContain('"custom":{"a":1,"z":2}');
    expect(serializeDocumentKeywordResults([result])).toBe(`[${serialized}]`);
    expect(estimateSerializedBytes(result)).toBe(new TextEncoder().encode(serialized).length);
    expect(serializeDocumentKeywordResult({ ...result, metadata: { date: new Date("2026-01-02T00:00:00Z") } }))
      .not.toBe(serializeDocumentKeywordResult({ ...result, metadata: { date: metadata.date } }));
  });

  it("keeps JSON rejection rules for unsupported values and cycles", () => {
    const result = { id: "a", language: "en", keywords: [], metadata: { bigint: 1n } };
    expect(() => serializeDocumentKeywordResult(result)).toThrow(TypeError);
    const cyclic: Record<string, unknown> = {};
    cyclic["self"] = cyclic;
    expect(() => serializeDocumentKeywordResult({ ...result, metadata: cyclic })).toThrow(TypeError);
    expect(() => estimateSerializedBytes(undefined)).toThrow(/JSON representation/);
  });

  it("preserves original identity when hooks edit their document", async () => {
    const metadata = { source: "notes" };
    const doc = (): InputDocument => ({ id: "a", title: "Original", body: "Alpha beta gamma", metadata });
    const hooks: DocumentExtractionOptions = {
      beforeExtractText(text, context) {
        context.document.id = "renamed";
        return text;
      },
      afterExtractKeywords(keywords, context) {
        context.document.title = "Rewritten";
        return keywords;
      },
    };
    const results = [extractFromDocument(doc(), hooks), ...extractFromDocuments([doc()], hooks)];
    for await (const item of extractFromDocumentStream(asStream([doc()]), hooks)) results.push(item);
    expect(results).toHaveLength(3);
    for (const item of results) {
      expect(item).toMatchObject({ id: "a", title: "Original" });
      expect(item.metadata).toBe(metadata);
    }
  });

  it("uses one options snapshot for cached and new languages in a batch", () => {
    const docs = ["en", "de", "en"].map((language) => ({ id: language, language, body: "Alpha beta gamma" }));
    const options: DocumentExtractionOptions = {
      top: 1,
      afterExtractKeywords(keywords) {
        this.top = 2;
        return keywords;
      },
    };
    expect(extractFromDocuments(docs, options).map((item) => item.keywords.length)).toEqual([1, 1, 1]);
  });

  it("keeps stream options and hooks stable across consumer edits", async () => {
    const languages = fc.shuffledSubarray(["en", "de", "fr"], { minLength: 2 });
    await fc.assert(fc.asyncProperty(languages, fc.integer({ min: 2, max: 8 }), async (distinct, repeats) => {
      // Always encounter a new language after the edit, then reuse the first.
      // With no features the words tie and beta wins by insertion order.
      const sequence = [...distinct, distinct[0]!];
      const body = "beta " + "alpha ".repeat(repeats);
      const docs = sequence.map((language, i) => ({ id: String(i), language, body }));
      const features = ["wfreq" as const];
      const options: DocumentExtractionOptions = { top: 2, n: 1, features };
      const observed: string[] = [];
      for await (const item of extractFromDocumentStream(asStream(docs), options)) {
        observed.push(item.language);
        expect(item.keywords.map((k) => k.keyword)).toEqual(["alpha", "beta"]);
        // For frequencies [1, repeats], mean + population stddev = repeats.
        expect(item.keywords[0]!.score).toBe(0.5);
        expect(item.keywords[1]!.score).toBeCloseTo(repeats / (repeats + 1), 14);
        options.top = 1;
        options.language = "it";
        options.afterExtractKeywords = () => [];
        features.length = 0;
      }
      expect(observed).toEqual(sequence);
    }), { numRuns: 20 });
  });

  it("serves queued pulls before return, closes the source once and skips later pulls", async () => {
    const events: string[] = [];
    async function* source() {
      try {
        for (const id of ["a", "b", "c"]) {
          events.push(id);
          yield { id, body: "Alpha" };
        }
      } finally {
        events.push("closed");
      }
    }
    const stream = extractFromDocumentStream(source());
    const replies = await Promise.all([stream.next(), stream.next(), stream.return(undefined), stream.next()]);
    expect(replies.map((item) => item.done ? "done" : item.value.id)).toEqual(["a", "b", "done", "done"]);
    expect(events).toEqual(["a", "b", "closed"]);
  });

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
      const options = () => ({ n: 2, top: 20, dedupLim: 1, stopwords: stopwords(), improvements: true });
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
