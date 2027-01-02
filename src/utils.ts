const CAPITAL_LETTER_PATTERN = /^(\s*([A-Z]))/;
// Zero-width joiners connect letters inside a word, as in Persian compounds.
const WORD_SOURCE = String.raw`\p{L}[\p{L}\p{M}\p{Nd}]*(?:(?:[.'’-]+|…+|[\u200C\u200D]+)[\p{L}\p{M}\p{Nd}]+)*`;
const TOKEN_PATTERN = new RegExp([
  // URLs, without trailing sentence punctuation.
  String.raw`(?:(?:[Hh][Tt][Tt][Pp][Ss]?|[Ff][Tt][Pp]):\/\/|[Ww]{3}\.)[^\s<>"'“”’«»]*[^\s<>"'“”’«»\p{P}]\/?`,
  // Email addresses. The bounded local part keeps failed matches linear.
  String.raw`[\p{L}\p{Nd}][\p{L}\p{M}\p{Nd}._%+-]{0,63}@(?:[\p{L}\p{Nd}-]+\.)+\p{L}{2,}`,
  WORD_SOURCE,
  // Numbers, including words that start with digits such as 5G or 4chan.
  String.raw`\p{Nd}+(?:[.,]\p{Nd}+)*(?:${WORD_SOURCE})?`,
  String.raw`(?:\p{Extended_Pictographic}\uFE0F?)+`,
  String.raw`\.{3,}`,
  String.raw`[^\s]`,
].join("|"), "gu");
const ASCII_PUNCTUATION = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
const COMMON_ABBREVIATIONS = new Set([
  "dr",
  "mr",
  "mrs",
  "ms",
  "prof",
  "sr",
  "sra",
  "jr",
  "st",
  "vs",
  "etc",
  "e.g",
  "i.e",
  "u.s",
  "u.k",
  "no",
  "nos",
]);
// These abbreviations are also ordinary sentence endings.
const SENTENCE_FINAL_ABBREVIATIONS = new Set(["etc", "no", "nos"]);
const SENTENCE_CLOSERS = new Set([`"`, `'`, ")", "]", "}", "»", "”", "’"]);
const ATTACHED_TRAILING_PUNCTUATION = new Set(["؟"]);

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
    .map((sentence) => tokenizeWords(sentence).filter((token) => !(startsWithApostrophe(token) && token.length > 1) && token.length > 0))
    .filter((sentence) => sentence.length > 0);
}

/**
 * Splits text into YAKE-style tokens.
 */
export function tokenizeWords(text: string): string[] {
  // Keep source offsets: whitespace separates a punctuation token from the word before it.
  const tokens = [...text.matchAll(TOKEN_PATTERN)];
  const expanded: string[] = [];

  for (let index = 0; index < tokens.length; index += 1) {
    const match = tokens[index]!;
    const token = match[0];
    const next = tokens[index + 1];
    const nextToken = next?.index === match.index + token.length ? next[0] : undefined;
    if (token === "…" && nextToken != null && SENTENCE_CLOSERS.has(nextToken)) {
      expanded.push(`${token}${nextToken}`);
      index += 1;
      continue;
    }

    if (nextToken === "." && shouldAttachTrailingPeriod(token, tokens[index + 2]?.[0], tokens[index + 3]?.[0])) {
      expanded.push(...splitContractions(`${token}.`));
      index += 1;
      continue;
    }

    if (nextToken != null && ATTACHED_TRAILING_PUNCTUATION.has(nextToken) && shouldAttachTrailingPunctuation(token)) {
      expanded.push(...splitContractions(`${token}${nextToken}`));
      index += 1;
      continue;
    }

    expanded.push(...splitContractions(token));
  }

  return expanded;
}

/**
 * Splits text into sentence strings.
 */
export function splitSentences(text: string): string[] {
  const sentences: string[] = [];
  let start = 0;
  let index = 0;
  let hasWord = false;

  while (index < text.length) {
    if (text[index] === "\n") {
      const next = skipWhitespace(text, index + 1);
      if (text.slice(index + 1, next).includes("\n")) {
        pushSentence(sentences, text.slice(start, index));
        start = next;
        hasWord = false;
      }
      index = next;
      continue;
    }

    if (!isSentenceTerminal(text[index]!)) {
      // Track this while scanning. Re-reading the prefix at each terminal is quadratic.
      hasWord ||= /[\p{L}\p{M}\p{Nd}]/u.test(String.fromCodePoint(text.codePointAt(index)!));
      index += 1;
      continue;
    }

    let end = index;
    while (end + 1 < text.length && text[end + 1] === text[end]) {
      end += 1;
    }
    while (end + 1 < text.length && SENTENCE_CLOSERS.has(text[end + 1]!)) {
      end += 1;
    }
    if (end + 1 < text.length && text[end + 1] === "." && text[end] !== ".") {
      end += 1;
    }

    const next = skipWhitespace(text, end + 1);
    if (shouldSplitSentence(text, start, index, end, next, hasWord)) {
      pushSentence(sentences, text.slice(start, end + 1));
      start = next;
      index = next;
      hasWord = false;
      continue;
    }

    index = end + 1;
  }

  pushSentence(sentences, text.slice(start));
  return sentences;
}

function splitContractions(token: string): string[] {
  const apostropheIndex = Math.max(token.lastIndexOf("'"), token.lastIndexOf("’"));

  if (apostropheIndex <= 0 || apostropheIndex >= token.length - 1) {
    return [token];
  }

  const base = token.slice(0, apostropheIndex);
  const suffix = token.slice(apostropheIndex);
  const normalizedSuffix = suffix.toLowerCase();

  if (["'s", "'re", "'ve", "'ll", "'d", "'m", "’s", "’re", "’ve", "’ll", "’d", "’m"].includes(normalizedSuffix)) {
    return base.length > 0 ? [base, suffix] : [token];
  }

  if ((normalizedSuffix === "'t" || normalizedSuffix === "’t") && /n$/iu.test(base)) {
    return [token.slice(0, -3), token.slice(-3)];
  }

  return [token];
}

function startsWithApostrophe(token: string): boolean {
  return token.startsWith("'") || token.startsWith("’");
}

function shouldAttachTrailingPeriod(token: string, nextNextToken?: string, tokenAfterCloser?: string): boolean {
  const normalized = token.toLowerCase();
  if (nextNextToken != null && !SENTENCE_CLOSERS.has(nextNextToken)
    && (/^\p{Lu}$/u.test(token) || SENTENCE_FINAL_ABBREVIATIONS.has(normalized))) {
    return true;
  }
  if (/\.\p{L}$/u.test(token) || (COMMON_ABBREVIATIONS.has(normalized) && !SENTENCE_FINAL_ABBREVIATIONS.has(normalized))) {
    return true;
  }
  // segtok keeps `word.` attached when a sentence closer follows AND there is more text after it.
  // When the closer is the last token of the input (e.g. `Histórias."` at end of a sentence)
  // the period is left as its own token instead.
  return nextNextToken != null && SENTENCE_CLOSERS.has(nextNextToken) && tokenAfterCloser != null;
}

function shouldAttachTrailingPunctuation(token: string): boolean {
  return /[\p{L}\p{M}\p{Nd}]$/u.test(token);
}

function isSentenceTerminal(char: string): boolean {
  return char === "." || char === "!" || char === "?";
}

function shouldSplitSentence(
  text: string,
  sentenceStart: number,
  punctuationIndex: number,
  terminalEndIndex: number,
  nextIndex: number,
  hasWord: boolean,
): boolean {
  if (nextIndex >= text.length) {
    return true;
  }

  if (nextIndex === terminalEndIndex + 1) {
    return false;
  }

  const punctuation = text[punctuationIndex]!;
  // segtok keeps isolated punctuation inside an already space-tokenized sentence.
  if (terminalEndIndex === punctuationIndex && punctuationIndex > sentenceStart && /\s/u.test(text[punctuationIndex - 1]!)) {
    return false;
  }
  if (punctuation !== ".") {
    return hasWord && nextIndex > punctuationIndex + 1;
  }

  if (isDecimalPoint(text, punctuationIndex) || isInitialism(text, punctuationIndex)
    || isNameInitial(text, sentenceStart, punctuationIndex, nextIndex)) {
    return false;
  }

  const previousWord = getPreviousWord(text, punctuationIndex).toLowerCase();
  if (COMMON_ABBREVIATIONS.has(previousWord)) {
    return SENTENCE_FINAL_ABBREVIATIONS.has(previousWord)
      && /^["'“‘«([]*\p{Lu}/u.test(text.slice(nextIndex, nextIndex + 4));
  }

  if (text[punctuationIndex + 1] === "»" && leadingSentenceChar(text, sentenceStart) === "«") {
    return false;
  }

  return nextIndex > punctuationIndex + 1;
}

function leadingSentenceChar(text: string, sentenceStart: number): string {
  let cursor = sentenceStart;
  while (cursor < text.length && /\s/u.test(text[cursor]!)) {
    cursor += 1;
  }
  return text[cursor] ?? "";
}

function isDecimalPoint(text: string, punctuationIndex: number): boolean {
  return isDigit(text[punctuationIndex - 1] ?? "") && isDigit(text[punctuationIndex + 1] ?? "");
}

function isInitialism(text: string, punctuationIndex: number): boolean {
  // Only the last two letter/period pairs and the preceding character
  // can affect this suffix match. Each code point takes at most two UTF-16
  // units, so eight units suffice even with supplementary-plane letters.
  const left = text.slice(Math.max(0, punctuationIndex - 7), punctuationIndex + 1);
  if (/(?:\b\p{L}\.){2,}$/u.test(left)) {
    return true;
  }

  return isLetter(text[punctuationIndex - 1] ?? "") && isLetter(text[punctuationIndex + 1] ?? "") && text[punctuationIndex + 2] === ".";
}

// As in segtok, a lone capital is an initial at the start of a sentence or after
// a capitalized word ("George W. Bush"), but not in "plan B. Then". Runs such as
// "met J. K. Rowling" also stay together.
function isNameInitial(text: string, sentenceStart: number, punctuationIndex: number, nextIndex: number): boolean {
  if (!/^\p{Lu}$/u.test(getPreviousWord(text, punctuationIndex))) {
    return false;
  }
  if (/^\p{Lu}\./u.test(text.slice(nextIndex, nextIndex + 2))) {
    return true;
  }

  let end = punctuationIndex - 1;
  while (end > sentenceStart && /[\s.]/u.test(text[end - 1]!)) {
    end -= 1;
  }
  return end <= sentenceStart || /^\p{Lu}/u.test(getPreviousWord(text, end));
}

function getPreviousWord(text: string, punctuationIndex: number): string {
  let start = punctuationIndex - 1;
  while (start >= 0 && isWordChar(text[start]!)) {
    start -= 1;
  }

  return text.slice(start + 1, punctuationIndex);
}

function isWordChar(char: string): boolean {
  return /^[\p{L}\p{M}\p{Nd}]$/u.test(char);
}

function skipWhitespace(text: string, index: number): number {
  let cursor = index;
  while (cursor < text.length && /\s/u.test(text[cursor]!)) {
    cursor += 1;
  }
  return cursor;
}

function pushSentence(sentences: string[], sentence: string): void {
  const trimmed = sentence.trim();
  if (trimmed.length > 0) {
    sentences.push(trimmed);
  }
}

/**
 * Returns the YAKE tag used for candidate generation and scoring.
 */
export function getTag(word: string, index: number, exclude: ReadonlySet<string>): string {
  const withoutCommas = word.replaceAll(",", "");
  if (isNumeric(withoutCommas) || isNumeric(withoutCommas.replace(".", ""))) {
    return "d";
  }

  let digitCount = 0;
  let alphaCount = 0;
  let excludeCount = 0;

  for (const char of word) {
    if (isDigit(char)) {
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

  if (isAllUpper(word)) {
    return "a";
  }

  if (word.length > 1 && isUpper(word[0]!) && index > 0 && countUppercase(word) === 1) {
    return "n";
  }

  return "p";
}

function isNumeric(value: string): boolean {
  return /^\p{Nd}+$/u.test(value);
}

function isDigit(char: string): boolean {
  return /^\p{Nd}$/u.test(char);
}

function isLetter(char: string): boolean {
  return /^\p{L}$/u.test(char);
}

function isUpper(char: string): boolean {
  return char.toUpperCase() === char && char.toLowerCase() !== char;
}

function isAllUpper(word: string): boolean {
  let sawLetter = false;

  for (const char of word) {
    if (!isLetter(char)) {
      continue;
    }

    sawLetter = true;
    if (!isUpper(char)) {
      return false;
    }
  }

  return sawLetter;
}

function countUppercase(word: string): number {
  let count = 0;

  for (const char of word) {
    if (isUpper(char)) {
      count += 1;
    }
  }

  return count;
}
