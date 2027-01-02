import type { BobbinYakeResult } from "./bobbin.js";
import type { KeywordScore } from "./KeywordExtractor.js";
import type { KeywordResult } from "./strategies.js";

/**
 * Configuration for the text highlighter utility.
 */
export interface TextHighlighterOptions {
  maxNgramSize?: number;
  highlightPre?: string;
  highlightPost?: string;
}

type HighlightInput = string | KeywordScore | KeywordResult | BobbinYakeResult;

export class TextHighlighter {
  readonly maxNgramSize: number;
  readonly highlightPre: string;
  readonly highlightPost: string;

  /**
   * Creates a highlighter that wraps matched keywords in HTML markers.
   */
  constructor(options: TextHighlighterOptions = {}) {
    this.maxNgramSize = options.maxNgramSize ?? 3;
    this.highlightPre = options.highlightPre ?? "<mark>";
    this.highlightPost = options.highlightPost ?? "</mark>";
  }

  /**
   * Highlights plain text, escaping source HTML. Wrapper markup is trusted.
   */
  highlight(text: string, keywords: Iterable<HighlightInput>): string {
    const matches: Array<{ start: number; end: number }> = [];
    const covered = new Uint8Array(text.length);

    for (const keyword of normalizeKeywords(keywords, this.maxNgramSize)) {
      // The tokenizer separates "don’t" into "do n’t", so that space may be missing in the source.
      const escaped = keyword.split(/\s+/)
        .map((word, index) => (index === 0 ? "" : /^n?['’]/iu.test(word) ? "\\s*" : "\\s+") + escapeRegExp(word))
        .join("");
      const pattern = new RegExp(`(^|[^\\p{L}\\p{M}\\p{Nd}\\u200C\\u200D])(${escaped})(?=$|[^\\p{L}\\p{M}\\p{Nd}\\u200C\\u200D])`, "giu");

      for (const match of text.matchAll(pattern)) {
        const fullMatch = match[0];
        const phrase = match[2];
        if (phrase == null) {
          continue;
        }
        const start = (match.index ?? 0) + fullMatch.indexOf(phrase);
        const end = start + phrase.length;

        if (covered.subarray(start, end).includes(1)) {
          continue;
        }

        covered.fill(1, start, end);
        matches.push({ start, end });
      }
    }

    if (matches.length === 0) {
      return escapeHtml(text);
    }

    matches.sort((left, right) => left.start - right.start);

    let cursor = 0;
    let highlighted = "";
    for (const match of matches) {
      highlighted += escapeHtml(text.slice(cursor, match.start));
      highlighted += `${this.highlightPre}${escapeHtml(text.slice(match.start, match.end))}${this.highlightPost}`;
      cursor = match.end;
    }

    highlighted += escapeHtml(text.slice(cursor));
    return highlighted;
  }
}

function normalizeKeywords(keywords: Iterable<HighlightInput>, maxNgramSize: number): string[] {
  return [...new Set([...keywords]
    .map((keyword) => toKeywordString(keyword).trim())
    .filter((keyword) => keyword.length > 0)
    .filter((keyword) => keyword.split(/\s+/).length <= maxNgramSize)
    .sort((left, right) => {
      const wordCountDiff = right.split(/\s+/).length - left.split(/\s+/).length;
      if (wordCountDiff !== 0) {
        return wordCountDiff;
      }

      return right.length - left.length;
    }))];
}

function toKeywordString(keyword: HighlightInput): string {
  if (typeof keyword === "string") {
    return keyword;
  }

  if (Array.isArray(keyword)) {
    return keyword[0];
  }

  return keyword.keyword;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}
