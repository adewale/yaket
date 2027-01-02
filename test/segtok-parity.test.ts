import { spawnSync } from "node:child_process";

import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import { benchmarkPython } from "../scripts/python-yake.js";
import { DEFAULT_EXCLUDE, extractKeywords, getTag } from "../src/index.js";
import { splitMulti, tokenizeWeb } from "../src/segtok.js";
import { multilingualCases } from "./fixtures/multilingual.js";
import { hasPythonReference, pythonPath } from "./helpers/python-reference.js";

const script = `
import json, string, sys
from segtok.segmenter import split_multi
from segtok.tokenizer import web_tokenizer, split_contractions
from yake.data.utils import get_tag
exclude = frozenset(string.punctuation)
result = []
for text in json.load(sys.stdin):
    tokens = split_contractions(web_tokenizer(text))
    result.append([[s for s in split_multi(text) if s], tokens, [get_tag(t, i, exclude) for i, t in enumerate(tokens)]])
json.dump(result, sys.stdout)
`;

function segtok(texts: string[]): [sentences: string[], tokens: string[], tags: string[]][] {
  const run = spawnSync("python3", ["-c", script], {
    input: JSON.stringify(texts),
    encoding: "utf8",
    maxBuffer: 100 * 1024 * 1024,
    env: { ...process.env, PYTHONPATH: pythonPath },
  });
  if (run.status !== 0) throw new Error(run.stderr || String(run.error));
  return JSON.parse(run.stdout) as ReturnType<typeof segtok>;
}

// Each group exercises rules that interact, so samples draw from one group or from all of them.
const words = ["a", "B", "the", "Foo", "BAR", "3", "2024", "x2", "Москва", "中文", "हिन्दी", "می\u200cخواهم", "café", "cafe\u0301", "🙂", "𝐀b", "ǅx", "Ⅷ", "①"];
const abbreviations = ["Dr", "No", "no", "etc", "vs", "Jan", "J", "K.", "J.-K", "U.S.", "e.g", "spp", "by", "Captain", "Señorita", "et al. ", "Nat. Genet. ", "(2001) Nature. "];
const inner = ["don’t", "don't", "WE'RE", "James'", "x''y", "ʼn", "fooʼsʼt", "5'-ACGT-3'", "km²", "m⁻²", "H₂SO₄²⁻", "(NH₄)₂", "re-\nuse", "1,000", "12:30", "a,b", "\u00ad"];
const web = ["http://x.org/a?b=c#d", "http://x.org.", "HTTP://u:p@h.co:80/", "ftp://a b@c.de", "x@y.org", "@me", "a@b", "www.foo.com/bar", "&amp;", "&nbsp;", "&copy2", "&#8217;", "&#x80;", "&bogus;", "&notit;"];
const marks = [..."()[]{}\"'“”’«».!?…。؟,;:-–_#/\\`|+=", "...", "::", "://", "\x85", "\x1c", "\ufeff"];
const separators = [" ", " ", " ", "", ". ", ". ", "? ", ", ", ") ", ".) ", ".\" ", " (", " and ", "\n", "\n\n", "\t", "\r\n"];

const textFrom = (pool: string[]) => fc
  .array(fc.tuple(fc.constantFrom(...pool), fc.constantFrom(...separators)), { maxLength: 24 })
  .map((parts) => parts.flat().join(""));
const sample = fc.oneof(
  textFrom([...words, ...abbreviations, ...marks]),
  textFrom([...words, ...inner, ...marks]),
  textFrom([...words, ...web, ...marks]),
  textFrom([...words, ...abbreviations, ...inner, ...web, ...marks]),
);

describe.skipIf(!hasPythonReference)("segtok parity", () => {
  it("splits and tags generated text exactly like Python", async () => {
    await fc.assert(fc.property(fc.array(sample, { minLength: 1, maxLength: 2_000, size: "max" }), (texts) => {
      for (const [index, [sentences, tokens, tags]] of segtok(texts).entries()) {
        const text = texts[index]!;
        expect(splitMulti(text), text).toEqual(sentences);
        expect(tokenizeWeb(text), text).toEqual(tokens);
        expect(tokens.map((token, position) => getTag(token, position, DEFAULT_EXCLUDE)), text).toEqual(tags);
      }
    }), { numRuns: 8 });
  }, 60_000);

  it("returns Python's keywords in Python's order for paragraphs with links, initials and contractions", () => {
    const noise = [
      "https://x.org/a_b?c=d", "joe@x.org", "www.foo.com/bar", "4chan", "5G", "don’t", "can't", "team’s", "J. K. Rowling",
      "George W. Bush", "etc.", "No. 5", "the answer is no.", "AT&amp;T", "km²", "(see Fig. 2)", "“Quoted text.”", "Москва",
    ];
    const options = [{}, { n: 4, windowSize: 3 }, { n: 2, windowSize: 2, dedupLim: 1 }];
    const samples = multilingualCases.flatMap(({ text, language }, source) => [0, 1, 2].map((variant) => {
      const tokens = text.split(/(?<=\s)(?=\S)/u).slice(0, 150);
      for (let count = 0; count < 5; count += 1) {
        tokens.splice((source * 31 + variant * 47 + count * 29) % tokens.length, 0, `${noise[(source + variant * 5 + count) % noise.length]!}${count === 0 ? "\n\n" : " "}`);
      }
      return { text: tokens.join(""), language, top: 20, ...options[variant] };
    }));
    for (const [index, { keywords }] of benchmarkPython(samples).entries()) {
      const { text, ...options } = samples[index]!;
      expect(extractKeywords(text, options).map(([keyword]) => keyword), text).toEqual(keywords.map(([keyword]) => keyword));
    }
  }, 60_000);
});
