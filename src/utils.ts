import { splitMulti, tokenizeWeb } from "./segtok.js";

const CAPITAL_LETTER_PATTERN = /^(\s*([A-Z]))/;
const ASCII_PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
// Python's str.isdigit also accepts superscripts and other digits that have no place value.
const DIGIT = /^[\p{Nd}\u00B2\u00B3\u00B9\u1369-\u1371\u19DA\u2070\u2074-\u2079\u2080-\u2089\u2460-\u2468\u2474-\u247C\u2488-\u2490\u24EA\u24F5-\u24FD\u24FF\u2776-\u277E\u2780-\u2788\u278A-\u2792\u{10A40}-\u{10A43}\u{10E60}-\u{10E68}\u{11052}-\u{1105A}\u{1F100}-\u{1F10A}]+$/u;

export const STOPWORD_WEIGHT = "bi" as const;
export const DEFAULT_EXCLUDE = new Set(ASCII_PUNCTUATION.split(""));

/**
 * Applies YAKE-style prefiltering before sentence/token processing.
 */
export function preFilter(text: string): string {
  const parts = text.split(/\r?\n/u);
  let buffer = "";
  let blankLine = false;

  for (const part of parts) {
    // Explicit paragraph boundaries also separate titles from lowercase or uncased bodies.
    const separator = blankLine || CAPITAL_LETTER_PATTERN.test(part) ? "\n\n" : " ";
    buffer += separator + part.replaceAll("\t", " ");
    blankLine = part.trim().length === 0;
  }

  return buffer;
}

/**
 * Splits text into tokenized sentences.
 */
export function tokenizeSentences(text: string): string[][] {
  return splitSentences(text)
    .map((sentence) => tokenizeWords(sentence).filter((token) => !isDetachedSuffix(token)));
}

/**
 * Splits text into words and punctuation with the rules of `segtok`, which
 * Python YAKE uses.
 */
export function tokenizeWords(text: string): string[] {
  return tokenizeWeb(text);
}

/**
 * Splits text into sentence strings with the rules of `segtok`. Blank lines
 * always end a sentence. Python YAKE replaces newlines before it splits.
 */
export function splitSentences(text: string): string[] {
  return text.split(/\n\s*\n/u).flatMap(splitMulti);
}

/**
 * Whether YAKE drops a token such as "'s". Upstream only recognizes the ASCII
 * apostrophe and keeps a curly "’s" in the text.
 * @internal
 */
export function isDetachedSuffix(token: string, curly = false): boolean {
  return token.length > 1 && (token.startsWith("'") || (curly && token.startsWith("’")));
}

/**
 * Returns the YAKE tag used for candidate generation and scoring.
 */
export function getTag(word: string, index: number, exclude: ReadonlySet<string>): string {
  const withoutCommas = word.replaceAll(",", "");
  if (isDigits(withoutCommas) || isDigits(withoutCommas.replace(".", ""))) {
    return "d";
  }

  let digitCount = 0;
  let alphaCount = 0;
  let excludeCount = 0;

  for (const char of word) {
    if (isDigits(char)) {
      digitCount += 1;
    }
    if (isLetter(char)) {
      alphaCount += 1;
    }
    if (exclude.has(char)) {
      excludeCount += 1;
    }
  }

  if ((digitCount > 0 && alphaCount > 0) || (digitCount === 0 && alphaCount === 0) || excludeCount > 1) {
    return "u";
  }

  // The equivalent of str.isupper: a cased letter and no lowercase or titlecase one.
  if (/\p{Uppercase}/u.test(word) && !/[\p{Lowercase}\p{Lt}]/u.test(word)) {
    return "a";
  }

  if (index > 0 && /^\p{Uppercase}./su.test(word) && word.match(/\p{Uppercase}/gu)!.length === 1) {
    return "n";
  }

  return "p";
}

function isDigits(value: string): boolean {
  return DIGIT.test(value);
}

function isLetter(char: string): boolean {
  return /^\p{L}$/u.test(char);
}
