import { describe, expect, it } from "vitest";

import { splitSentences, tokenizeWords } from "../src/index.js";

describe("tokenizer and sentence splitting parity", () => {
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
