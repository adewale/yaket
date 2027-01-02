import { describe, expect, it } from "vitest";

import { TextHighlighter } from "../src/index.js";

describe("TextHighlighter", () => {
  it("escapes source markup before, inside, and after highlighted text", () => {
    const highlighter = new TextHighlighter({ highlightPre: '<span class="hit">', highlightPost: "</span>" });
    expect(highlighter.highlight('<img src=x onerror="alert(1)"> <script> & \'tail\'', ["<script>"]))
      .toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; <span class="hit">&lt;script&gt;</span> &amp; &#39;tail&#39;');
  });

  it.each([{ keywords: [] }, { keywords: ["absent"] }, { keywords: ["too many words in this keyword"] }])("escapes source markup even with no selected matches ($keywords)", ({ keywords }) => {
    expect(new TextHighlighter().highlight('<img src=x onerror="alert(1)"> &amp;', keywords))
      .toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp;amp;');
  });

  it("keeps source offsets when entities expand during escaping", () => {
    expect(new TextHighlighter().highlight("< & keyword & keyword >", ["keyword"]))
      .toBe("&lt; &amp; <mark>keyword</mark> &amp; <mark>keyword</mark> &gt;");
  });

  it("highlights longer phrases before their subphrases", () => {
    const highlighter = new TextHighlighter();
    const text = "Google Cloud Platform helps teams build on Google Cloud.";
    const highlighted = highlighter.highlight(text, ["Google Cloud Platform", "Google Cloud"]);

    expect(highlighted).toBe("<mark>Google Cloud Platform</mark> helps teams build on <mark>Google Cloud</mark>.");
  });

  it("accepts Bobbin-style keyword objects", () => {
    const highlighter = new TextHighlighter({ highlightPre: "<span>", highlightPost: "</span>" });
    const text = "Machine learning improves machine learning systems.";
    const highlighted = highlighter.highlight(text, [{ keyword: "machine learning", score: 0.1 }]);

    expect(highlighted).toBe("<span>Machine learning</span> improves <span>machine learning</span> systems.");
  });

  it("does not highlight substrings inside larger words", () => {
    const highlighter = new TextHighlighter();
    const text = "keywordish keyword keyword.";
    const highlighted = highlighter.highlight(text, ["keyword"]);

    expect(highlighted).toBe("keywordish <mark>keyword</mark> <mark>keyword</mark>.");
  });

  it("escapes regex metacharacters in keywords", () => {
    const highlighter = new TextHighlighter();
    const text = "Use C++ and C# to build systems.";
    const highlighted = highlighter.highlight(text, ["C++", "C#"]);

    expect(highlighted).toBe("Use <mark>C++</mark> and <mark>C#</mark> to build systems.");
  });

  it("respects maxNgramSize filtering and leaves text unchanged when nothing matches", () => {
    const highlighter = new TextHighlighter({ maxNgramSize: 1 });
    const text = "Google Cloud Platform helps teams.";

    expect(highlighter.highlight(text, ["Google Cloud Platform"])) .toBe(text);
  });

  it("matches phrases across line breaks and repeated spaces", () => {
    expect(new TextHighlighter().highlight("machine\nlearning and machine  learning", ["machine learning"]))
      .toBe("<mark>machine\nlearning</mark> and <mark>machine  learning</mark>");
  });

  it("matches contractions that the tokenizer separated", () => {
    expect(new TextHighlighter().highlight("The team’s plan. We don’t ship.", ["team ’s plan", "do n’t ship"]))
      .toBe("The <mark>team’s plan</mark>. We <mark>don’t ship</mark>.");
  });

  it("treats combining marks and zero-width joiners as part of a word", () => {
    const highlighter = new TextHighlighter();
    for (const [text, keyword] of [["हिन्दी", "हिन"], ["cafe\u0301", "cafe"], ["می\u200cخواهم", "خواهم"]] as const) {
      expect(highlighter.highlight(text, [keyword])).toBe(text);
    }
  });

  it("handles many matches without comparing every pair", () => {
    // The pairwise version took over a minute on this input.
    const text = "alpha beta ".repeat(100_000);
    expect(new TextHighlighter().highlight(text, ["alpha", "beta"])).toBe("<mark>alpha</mark> <mark>beta</mark> ".repeat(100_000));
  });
});
