import * as fc from "fast-check";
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

  it("keeps blank lines as boundaries for lowercase and non-Latin document bodies", async () => {
    await fc.assert(fc.property(
      fc.constantFrom("search", "Москва", "نظام", "研究所"),
      fc.constantFrom("\n\n", "\r\n\r\n", "\n \t\n"),
      (body, gap) => {
        expect(splitSentences(`Workers${gap}${body}`)).toEqual(["Workers", body]);
        expect(splitSentences(preFilter(`Workers${gap}${body}`))).toEqual(["Workers", body]);
        const { keywords } = extractFromDocument({ id: "doc", title: "Workers", body }, { n: 2, stopwords: [], improvements: true });
        expect(keywords.map((entry) => entry.keyword).sort()).toEqual(["Workers", body].sort());
        expect(keywords.find((entry) => entry.keyword === body)?.sentenceIds).toEqual([1]);
      },
    ));
    expect(splitSentences(preFilter("Soft wrap\ncontinues here"))).toEqual(["Soft wrap continues here"]);
  });

  it("keeps a bracketed citation together after a quotation that ends before et al.", () => {
    // Output of Python. The space before "et al." belongs to the previous segment.
    expect(splitSentences('a (a." et al. .')).toEqual(['a (a." et al. .']);
    expect(splitSentences('a a." et al. .')).toEqual(['a a." et al.', "."]);
  });

  it("splits lowercase contractions only, whatever letter precedes the apostrophe", () => {
    expect(tokenizeWords("İstanbul's İ’m WE'RE")).toEqual(["İstanbul", "'s", "İ", "’m", "WE'RE"]);
  });

  it("tags Unicode decimal digits consistently and excludes them from keywords", async () => {
    await fc.assert(fc.property(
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

  it("splits negative contractions with either apostrophe", () => {
    expect(tokenizeWords("don’t can't ISN’T")).toEqual(["do", "n’t", "ca", "n't", "ISN’T"]);
    // Only the ASCII form is short enough to count as a stopword. Python YAKE
    // ranks the curly one, which this expectation was taken from.
    const text = "We don’t ship on Fridays because teams don’t test releases. Customers don’t wait.";
    expect(extractKeywords(text, { top: 3 }).map(([keyword]) => keyword))
      .toEqual(["n’t test releases", "ship on Fridays", "Fridays because teams"]);
  });

  it("keeps initials with a name except before another initial", () => {
    expect(splitSentences("George W. Bush met J. K. Rowling. E. coli grows.")).toEqual([
      "George W. Bush met J.", "K. Rowling.", "E. coli grows.",
    ]);
    expect(splitSentences("As shown by J. Smith et al., J. Biol. Chem. We chose plan B. Then we left.")).toEqual([
      "As shown by J. Smith et al., J. Biol.", "Chem.", "We chose plan B.", "Then we left.",
    ]);
    expect(extractKeywords("George W. Bush visited Texas. George W. Bush spoke about energy policy.").map(([keyword]) => keyword))
      .toContain("George W. Bush");
  });

  it("ends a sentence after no, nos and etc only before a capital", () => {
    expect(tokenizeSentences("We sell pears, etc. Customers like fruit. The answer is no. “Tourists” arrived.")).toEqual([
      ["We", "sell", "pears", ",", "etc", "."],
      ["Customers", "like", "fruit", "."],
      ["The", "answer", "is", "no", "."],
      ["“", "Tourists", "”", "arrived", "."],
    ]);
    expect(splitSentences("No. 5 and no. of items, etc. and more.")).toEqual(["No. 5 and no. of items, etc. and more."]);
  });

  it("keeps digit-initial words whole so that no fragment becomes a keyword", () => {
    expect(tokenizeWords("5G 4chan 23andMe 1990s 3.5mm 1,000km 3.14 42.")).toEqual([
      "5G", "4chan", "23andMe", "1990s", "3.5mm", "1,000km", "3.14", "42", ".",
    ]);
    expect(extractKeywords("Users left 4chan and 23andMe after breaches.").map(([keyword]) => keyword).sort())
      .toEqual(["Users", "Users left", "breaches", "left"]);
  });

  it("keeps URLs and email addresses whole and out of the keywords", () => {
    expect(tokenizeWords("See https://x.org/a_b?c=d or joe.b+c@mail.example.com or (http://foo.com/bar/)!")).toEqual([
      "See", "https://x.org/a_b?c=d or joe.b+c@mail.example.com", "or", "(", "http://foo.com/bar/", ")", "!",
    ]);
    // A URL's user part reaches any later "@" in segtok. It also needs a scheme
    // and does not recognize an address that punctuation follows.
    expect(tokenizeWords("Mail joe@x.org today")).toEqual(["Mail", "joe@x.org", "today"]);
    expect(tokenizeWords("www.foo.com/bar http://x.org.")).toEqual(["www.foo.com", "/", "bar", "http", "://", "x.org", "."]);
    const keywords = extractKeywords("Read the report at https://www.example.com/blog/post-title?utm_source=x before asking joe@example.com today.");
    expect(keywords.map(([keyword]) => keyword).filter((keyword) => /http|blog|post|utm|source|joe|example/u.test(keyword))).toEqual([]);
  });

  it("keeps words joined by a zero-width non-joiner whole", () => {
    expect(tokenizeWords("می\u200cخواهم کتاب\u200cهای خوب")).toEqual(["می\u200cخواهم", "کتاب\u200cهای", "خوب"]);
  });

  it("decodes character references like Python's html.unescape", () => {
    expect(tokenizeWords("AT&amp;T&nbsp;says &lt;b&gt; caf&eacute; &#8217;n &#x80; &copy2 &notit; &bogus; &#0;")).toEqual([
      "AT", "&", "T", "says", "<", "b", ">", "café", "’n", "€", "©", "2", "¬", "it", ";", "&", "bogus", ";", "\ufffd",
    ]);
  });

  it("does not rescan the sentence prefix at each terminal", () => {
    // A quadratic version takes several minutes on these inputs.
    expect(splitSentences("#! ".repeat(400_000))).toHaveLength(400_000);
    expect(splitSentences("is. ".repeat(300_000))).toHaveLength(1);
    expect(tokenizeWords("a://b.c/(".repeat(30_000)).length).toBeGreaterThan(0);
  });
});
