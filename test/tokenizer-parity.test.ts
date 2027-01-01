import fc from "fast-check";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_EXCLUDE, extractFromDocument, extractKeywords, getTag, preFilter,
  splitSentences, tokenizeSentences, tokenizeWords,
} from "../src/index.js";

describe("tokenizer and sentence splitting parity", () => {
  it("distinguishes a separate period in tokenized prose from a sentence ending", () => {
    expect(tokenizeSentences("Arquivo.pt . Nesta plataforma.")).toEqual([
      ["Arquivo.pt", ".", "Nesta", "plataforma", "."],
    ]);
    expect(tokenizeSentences("Visit example.org. See 3.14.")).toEqual([
      ["Visit", "example.org", "."], ["See", "3.14", "."],
    ]);
    expect(tokenizeSentences("Dr . Smith observed a signal . Results followed .")).toEqual([
      ["Dr", ".", "Smith", "observed", "a", "signal", ".", "Results", "followed", "."],
    ]);
    expect(tokenizeWords("data . . . science")).toEqual(["data", ".", ".", ".", "science"]);
  });

  it("keeps blank lines as boundaries for lowercase and non-Latin document bodies", () => {
    fc.assert(fc.property(
      fc.constantFrom("search", "Москва", "نظام", "研究所"),
      fc.constantFrom("\n\n", "\r\n\r\n", "\n \t\n"),
      (body, gap) => {
        expect(splitSentences(`Workers${gap}${body}`)).toEqual(["Workers", body]);
        expect(splitSentences(preFilter(`Workers${gap}${body}`))).toEqual(["Workers", body]);
        const { keywords } = extractFromDocument({ id: "doc", title: "Workers", body }, { n: 2, stopwords: [] });
        expect(keywords.map((entry) => entry.keyword).sort()).toEqual(["Workers", body].sort());
        expect(keywords.find((entry) => entry.keyword === body)?.sentenceIds).toEqual([1]);
      },
    ));
    expect(splitSentences(preFilter("Soft wrap\ncontinues here"))).toEqual(["Soft wrap continues here"]);
  });

  it("uses original string offsets when lowercase expands a character before an apostrophe", () => {
    expect(tokenizeWords("İstanbul's İ’m WE'RE")).toEqual(["İstanbul", "'s", "İ", "’m", "WE", "'RE"]);
  });

  it("tags Unicode decimal digits consistently and excludes them from keywords", () => {
    fc.assert(fc.property(
      fc.constantFrom(0x30, 0x660, 0x966, 0xff10, 0x1d7ce),
      fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 3, maxLength: 12 }),
      (zero, digits) => {
        const number = digits.map((digit) => String.fromCodePoint(zero + digit)).join("");
        expect(getTag(number, 0, DEFAULT_EXCLUDE)).toBe("d");
        expect(getTag(`${number}.${number}`, 0, DEFAULT_EXCLUDE)).toBe("d");
        expect(getTag(`item${number}`, 0, DEFAULT_EXCLUDE)).toBe("u");
        expect(extractKeywords(number)).toEqual([]);
      },
    ));
  });

  it("keeps adjacent emoji in one token like segtok", () => {
    expect(tokenizeWords('🙂 🙂🙂 "')).toEqual(["🙂", "🙂🙂", '"']);
  });

  it("does not split a punctuation-only sentence prefix", () => {
    expect(splitSentences('First sentence. ?" data science "')).toEqual([
      "First sentence.",
      '?" data science "',
    ]);
  });

  it("does not split terminal punctuation from an adjacent suffix", () => {
    expect(splitSentences('First sentence. data science !"-')).toEqual([
      "First sentence.",
      'data science !"-',
    ]);
  });

  it("keeps trailing periods attached to abbreviations and initialisms", () => {
    expect(tokenizeWords("Dr. Smith met the U.S. team.")).toEqual([
      "Dr.",
      "Smith",
      "met",
      "the",
      "U.S.",
      "team",
      ".",
    ]);
    expect(tokenizeWords("Ph.D. students read e.g. examples.")).toEqual([
      "Ph.D.",
      "students",
      "read",
      "e.g.",
      "examples",
      ".",
    ]);
    expect(tokenizeWords("No. 5 is ready.")).toEqual([
      "No.",
      "5",
      "is",
      "ready",
      ".",
    ]);
  });

  it("preserves initialism boundaries after long prefixes and supplementary characters", () => {
    const prefix = "Earlier sentence. ".repeat(40);
    const earlier = Array<string>(40).fill("Earlier sentence.");
    expect(splitSentences(prefix + "The U.S.A. team won. Next.")).toEqual([
      ...earlier, "The U.S.A. team won.", "Next.",
    ]);
    expect(splitSentences(prefix + "😀A.B. team won. Next.")).toEqual([
      ...earlier, "😀A.B. team won.", "Next.",
    ]);
    expect(splitSentences(prefix + "See oneA.B. Next.")).toEqual([
      ...earlier, "See oneA.B.", "Next.",
    ]);
  });

  it("splits ellipsis-delimited sentences like segtok", () => {
    expect(splitSentences("Wait... what happened? Really...")).toEqual([
      "Wait...",
      "what happened?",
      "Really...",
    ]);
    expect(tokenizeWords("Wait...")).toEqual(["Wait", "..."]);
  });

  it("keeps parenthetical terminal punctuation inside the same sentence", () => {
    expect(splitSentences("Quoted parenthetical (really?). Next sentence.")).toEqual([
      "Quoted parenthetical (really?).",
      "Next sentence.",
    ]);
    expect(tokenizeWords("He said [wow.].")).toEqual([
      "He",
      "said",
      "[",
      "wow.",
      "]",
      ".",
    ]);
  });

  it("handles multilingual punctuation more like segtok", () => {
    expect(splitSentences("«Bonjour.» Ensuite.")).toEqual([
      "«Bonjour.» Ensuite.",
    ]);
    expect(splitSentences("Dra. Maria escreveu. Outra frase.")).toEqual([
      "Dra.",
      "Maria escreveu.",
      "Outra frase.",
    ]);
    expect(tokenizeWords("مرحبا. كيف الحال؟")).toEqual([
      "مرحبا",
      ".",
      "كيف",
      "الحال؟",
    ]);
    expect(tokenizeWords("你好……再见。")).toEqual([
      "你好……再见",
      "。",
    ]);
  });

  it("does not attach a trailing period when the closer is the last token (segtok parity)", () => {
    // segtok: web_tokenizer('"Conta-me Histórias."') -> ['"', 'Conta-me', 'Histórias', '.', '"']
    expect(tokenizeWords("\"Conta-me Histórias.\"")).toEqual([
      "\"",
      "Conta-me",
      "Histórias",
      ".",
      "\"",
    ]);
    // segtok: web_tokenizer('See (a.)') -> ['See', '(', 'a', '.', ')']
    expect(tokenizeWords("See (a.)")).toEqual([
      "See",
      "(",
      "a",
      ".",
      ")",
    ]);
  });

  it("still attaches a trailing period when content follows the closer (segtok parity)", () => {
    // existing behavior, kept as a regression: He said [wow.]. -> wow. attached, ] standalone
    expect(tokenizeWords("He said [wow.].")).toEqual([
      "He",
      "said",
      "[",
      "wow.",
      "]",
      ".",
    ]);
  });
});
