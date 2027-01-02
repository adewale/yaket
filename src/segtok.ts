/**
 * Port of the sentence segmenter and web tokenizer from segtok 1.5.11, which
 * Python YAKE uses. Follow segtok's rules here, including its quirks: a
 * different split changes term positions, frequencies and therefore rankings.
 * `test/segtok-parity.test.ts` compares both implementations.
 *
 * segtok is Copyright 2020 Florian Leitner and is used under the MIT License:
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { unescapeHtml } from "./html-entities.js";

// JavaScript's \w, \s and \b differ from Python's even with the u flag.
const W = String.raw`\p{Alphabetic}\p{M}\p{Nd}\p{Pc}\p{Join_Control}`;
const S = String.raw`\p{White_Space}`;
const BOUNDARY = `(?:(?<=[${W}])(?![${W}])|(?<![${W}])(?=[${W}]))`;
// Python's $ also matches before a final newline.
const END = String.raw`(?=\n?$)`;
const TERMINALS = ".!?\u203C\u203D\u2047\u2048\u2049\u3002\uFE52\uFE57\uFF01\uFF0E\uFF1F\uFF61";
const HYPHENS = String.raw`\u00AD\u058A\u05BE\u0F0C\u1400\u1806\u2010-\u2012\u2E17\u30A0\-`;
const LETTERS = String.raw`\p{Ll}\p{Lm}\p{Lt}\p{Lu}`;
const ALNUM = String.raw`[${LETTERS}\p{Nd}\p{Nl}]`;
const APOSTROPHES = "'\u00B4\u02B9\u02BC\u2019\u2032";
const APOSTROPHE = String.raw`[\u00B4\u02B9\u02BC\u2019\u2032]`;

// Sentences -----------------------------------------------------------------

const SEGMENT_END = new RegExp(String.raw`([${TERMINALS}]['\u2019"\u201D]?[\]\)]*[${S}]+|\n{2,})`, "u");
const ABBREVIATION_END = new RegExp([
  String.raw`(?<![${W}])(?:[Aa]pprox|Capt|[Cc]f|Col|Dr|[Ff]\.?e|[Ff]igs?|Gen|[Ee]\.?g|[Ii]\.?e|[Ii]\.?v`,
  String.raw`|Mag|[Mm]ed|Mr|Mrs|Mt|[Nn]at|No|[Nn]r|[Pp]\.e|[Pp]hil|[Pp]rof|[Rr]er`,
  String.raw`|[Ss]ci|Sgt|Sr|Sra|Srta|St|[Uu]niv|[Vv]ol|[Vv]s|z\.B|Z\.b`,
  String.raw`|Jän|Jan|Ene|Feb|Mär|Mar|Apr|Abr|May|Jun|Jul|Aug|Sep|Sept|Oct|Okt|Nov|Dic|Dez|Dec`,
  String.raw`|E\.U|U\.K|U\.S)${END}`,
  // A single character or a number that forms the whole segment.
  String.raw`|^[^${S}]${END}|^\p{Nd}+${END}`,
  // Initials after a title, in an author list or after an opening bracket.
  String.raw`|(?:${BOUNDARY}(?:[Bb]y|[Cc](?:aptain|ommander)|[Dd]o[ck]tor|[Gg]eneral|[Mm](?:ag)?is(?:ter|s)`,
  String.raw`|[Pp]rofessor|[Ss]eñor(?:it)?a?)[${S}]`,
  String.raw`|(?:(?<!${BOUNDARY}\p{Lu}\p{Lm}?),(?:[${S}]and)?|(?<!${BOUNDARY}[\p{Lu},]\p{Lm}?)[${S}]and)[${S}]`,
  String.raw`|[\[\(])(?:[\p{Lu}\p{Lt}]\p{Lm}?\.[${HYPHENS}]?)?[\p{Lu}\p{Lt}]\p{Lm}?${END}`,
].join(""), "u");
const DATE_DIGITS_END = new RegExp(String.raw`(?<![${W}])[0123]?[0-9]${END}`, "u");
const MONTH_START = /^(?:J[äa]n|Ene|Feb|M[äa]r|A[pb]r|May|Jun|Jul|Aug|Sep|O[ck]t|Nov|D[ei][cz]|0?[1-9]|1[012])/u;
const MIDDLE_INITIAL_END = new RegExp(String.raw`(?<![${W}])\p{Lu}\p{Ll}+[^${W}]+\p{Lu}${END}`, "u");
const UPPER_WORD_START = new RegExp(String.raw`^\p{Lu}\p{Ll}+(?![${W}])`, "u");
const LONE_WORD = new RegExp(String.raw`^\p{Ll}[\p{Ll}\p{Nd}${HYPHENS}]*${END}`, "u");
// segtok also allows a hyphenated rest, but the part before the hyphen decides.
const LOWER_WORD_START = new RegExp(String.raw`^\p{Ll}+(?![${W}])`, "u");
const CONTINUATION_START = new RegExp(
  String.raw`^(?:and|are|between|by|from|has|into|is|of|or|than|that|through|via|was|were|whether|with)(?![${W}])`, "u",
);
const BEFORE_LOWER_END = new RegExp(
  String.raw`(?:[${TERMINALS}]"[\)\]]*|[${TERMINALS}][\)\]]+|(?<![${W}])(?:spp|\p{L}\p{Ll}?)\.)[${S}]+$`, "u",
);
const UPPER_CASE_END = new RegExp(String.raw`(?<![${W}])[\p{Lu}\p{Lt}]\p{L}*\.[${S}]+$`, "u");
const UPPER_CASE_START = new RegExp(
  String.raw`^(?:(?:\(\p{Nd}{4}\)[${S}])?[\p{Lu}\p{Lt}]\p{L}*|\p{Nd}+)[.,:][${S}]+`, "u",
);
const ET_AL = " et al. ";
const SHORT_SENTENCE_LENGTH = 55;
const PYTHON_SPACE = new RegExp(String.raw`[${S}\x1c-\x1f]`, "u");

/** segtok's `split_multi`: single newlines may occur inside a sentence. */
export function splitMulti(text: string): string[] {
  const sentences: string[] = [];
  const push = (from: number, to: number): void => {
    const sentence = strip(text, from, to);
    if (sentence.length > 0) sentences.push(sentence);
  };

  // Offsets keep repeated joins linear. `tail` is the last joined segment. Of the
  // checks for the end of a sentence, only ET_AL can reach back past its start.
  let start = 0;
  let end = -1;
  let tail = "";
  let round = new OpenBrackets("(", ")");
  let square = new OpenBrackets("[", "]");

  for (const segment of joinAbbreviations(text.split(SEGMENT_END))) {
    const from = Math.max(end, 0);
    if (end >= 0) {
      const short = isShort(segment) || isShort(text.slice(start, Math.min(end, start + 2 * SHORT_SENTENCE_LENGTH)));
      const joins = (BEFORE_LOWER_END.test(tail) && LOWER_WORD_START.test(segment))
        || (short && [round, square].some((brackets) => brackets.isOpen() && (
          brackets.closesEarlier(segment) || (end - start >= ET_AL.length && text.endsWith(ET_AL, end))
          || (UPPER_CASE_END.test(tail) && UPPER_CASE_START.test(segment))
        )))
        || CONTINUATION_START.test(segment);
      if (!joins) {
        push(start, end);
        start = end;
        round = new OpenBrackets("(", ")");
        square = new OpenBrackets("[", "]");
      }
    }
    tail = segment;
    end = from + segment.length;
    round.add(segment);
    square.add(segment);
  }
  if (end >= 0) push(start, end);
  return sentences;
}

/** Joins segments when the terminal between them belongs to an abbreviation. */
function* joinAbbreviations(spans: readonly string[]): Generator<string> {
  let pending: string[] = [];
  for (let index = 0; index < spans.length; index += 1) {
    const span = spans[index]!;
    pending.push(span);
    if (index % 2 === 0) continue;

    const previous = spans[index - 1]!;
    const next = spans[index + 1] ?? "";
    const joins = PYTHON_SPACE.test(previous.slice(-1)) || (span.startsWith(".") && (
      ABBREVIATION_END.test(previous) || LONE_WORD.test(next)
      || (DATE_DIGITS_END.test(previous) && MONTH_START.test(next))
      || (MIDDLE_INITIAL_END.test(previous) && UPPER_WORD_START.test(next))
    ));
    if (!joins) {
      yield pending.join("");
      pending = [];
    }
  }
  if (pending.length > 0) yield pending.join("");
}

/** Bracket nesting counted from the first opening bracket, as in segtok. */
class OpenBrackets {
  private nesting: number | undefined;

  constructor(private readonly open: string, private readonly close: string) {}

  add(text: string): void {
    for (const char of text) {
      if (char === this.open) this.nesting = (this.nesting ?? 0) + 1;
      else if (char === this.close && this.nesting != null) this.nesting -= 1;
    }
  }

  isOpen(): boolean {
    return (this.nesting ?? 0) > 0;
  }

  /** Whether the text closes more brackets than it opens, counted from its last closing bracket. */
  closesEarlier(text: string): boolean {
    let nesting = 0;
    for (let index = text.lastIndexOf(this.close); index >= 0; index -= 1) {
      if (text[index] === this.close) nesting += 1;
      else if (text[index] === this.open) nesting -= 1;
    }
    return nesting > 0;
  }
}

/** Python measures length in code points. Two code units are the most one can take. */
function isShort(text: string): boolean {
  return text.length < SHORT_SENTENCE_LENGTH
    || (text.length < 2 * SHORT_SENTENCE_LENGTH && [...text].length < SHORT_SENTENCE_LENGTH);
}

function strip(text: string, from: number, to: number): string {
  let start = from;
  let end = to;
  while (start < end && PYTHON_SPACE.test(text[start]!)) start += 1;
  while (end > start && PYTHON_SPACE.test(text[end - 1]!)) end -= 1;
  return text.slice(start, end);
}

// Words ---------------------------------------------------------------------

const SPACES = new RegExp(`[${S}]+`, "u");
const HYPHENATED_LINEBREAK = new RegExp(
  String.raw`(${ALNUM}[${HYPHENS}])[\p{Zs}\t]*(?:\r\n|\n|\r|\u2028)[\p{Zs}\t]*(${ALNUM})`, "gu",
);

interface WordRules {
  word: RegExp;
  wordStart: RegExp;
  contraction: RegExp;
}

/**
 * @param letter A letter or number.
 * @param loose Apostrophes that may occur anywhere in a word.
 * @param strict Apostrophes that must join two letters or follow a final "s".
 */
function wordRules(letter: string, loose: string, strict: string): WordRules {
  const word = `((?:${[
    String.raw`${letter}\.(?!\.\.)`,
    `${letter},(?=${ALNUM})`,
    String.raw`[\p{Nd}\p{Nl}]:(?=[\p{Nd}\p{Nl}])`,
    `${letter}${APOSTROPHE}?[${HYPHENS}](?=${ALNUM})`,
    `${loose}(?!${loose})`,
    `${letter}${strict}(?=${ALNUM})`,
    `s${strict}$`,
    // Units such as km².
    String.raw`${BOUNDARY}[yzafpn\u00B5mcdhkMGTPEZY]?[${LETTERS}]{1,3}\u207B?[\u00B9\u00B2\u00B3]$`,
    // Formulas such as H₂SO₄. The bound, which segtok lacks, keeps failed matches linear.
    String.raw`${BOUNDARY}(?:[A-Z][a-z]?|[\)\]]){1,100}[\u2080-\u2089]+(?:[\u00B2\u00B3]?[\u207A\u207B])?`,
    letter,
  ].join("|")})+)`;
  return {
    word: new RegExp(word, "u"),
    wordStart: new RegExp(`^${word}`, "u"),
    contraction: new RegExp(`^(?:${letter})+(?:[${HYPHENS}](?:${letter})+)*[${APOSTROPHES}](?:d|ll|m|re|s|t|ve)$`, "u"),
  };
}

const SEGTOK_RULES = wordRules(ALNUM, APOSTROPHE, "'");
// Combining marks belong to their letter, and a curly apostrophe works like a straight one.
const IMPROVED_RULES = wordRules(String.raw`${ALNUM}\p{M}*`, String.raw`[\u00B4\u02B9\u02BC\u2032]`, "['’]");
const APOSTROPHE_START = new RegExp(`^${APOSTROPHE}`, "u");

/**
 * segtok's `web_tokenizer` followed by `split_contractions`. With `improved`,
 * it departs from segtok where `docs/improvements.md` says so.
 */
export function tokenizeWeb(text: string, improved = false): string[] {
  const rules = improved ? IMPROVED_RULES : SEGTOK_RULES;
  const tokens: string[] = [];
  let position = 0;
  for (const [start, end] of improved ? findCommonAddresses(text) : findAddresses(text)) {
    for (const token of tokenizeSpan(unescapeHtml(text.slice(position, start)), rules)) tokens.push(token);
    tokens.push(text.slice(start, end));
    position = end;
  }
  for (const token of tokenizeSpan(unescapeHtml(text.slice(position)), rules)) tokens.push(token);
  return tokens.flatMap((token) => rules.contraction.test(token) ? splitContraction(token) : [token]);
}

/** segtok's `word_tokenizer`. */
function tokenizeSpan(text: string, { word, wordStart }: WordRules): string[] {
  const tokens = text.replace(HYPHENATED_LINEBREAK, "$1$2").split(SPACES)
    .flatMap((span) => span.split(word)).filter((token) => token.length > 0);

  // Separate the sentence terminal from one of the last three tokens.
  for (let index = tokens.length - 1; index >= Math.max(0, tokens.length - 3); index -= 1) {
    const token = tokens[index]!;
    const hasTerminal = [...token].some((char) => TERMINALS.includes(char));
    if (!hasTerminal && (!wordStart.test(token) || APOSTROPHE_START.test(token))) continue;

    if (hasTerminal && token.length > 1 && token !== "...") {
      if (TERMINALS.includes(token.at(-1)!)) tokens.splice(index, 1, token.slice(0, -1), token.at(-1)!);
      else if (TERMINALS.includes(token[0]!)) tokens.splice(index, 1, token[0]!, token.slice(1));
    }
    break;
  }

  return tokens.flatMap((token) => {
    let end = token.length;
    while (end > 1 && ",;:".includes(token[end - 1]!)) end -= 1;
    return end === token.length ? [token] : [token.slice(0, end), ...token.slice(end)];
  });
}

function splitContraction(token: string): string[] {
  // Some apostrophes are also letters, so a token can hold several.
  const parts: string[] = [];
  let suffix = token;
  for (let index = token.length - 1; index >= 0; index -= 1) {
    if (!APOSTROPHES.includes(token[index]!)) continue;
    const at = token.length > 2 && index + 2 === token.length && token.endsWith("t") && token[index - 1] === "n"
      ? index - 1
      : index;
    parts.push(token.slice(0, at));
    suffix = token.slice(at);
  }
  return [...parts, suffix];
}

// Web addresses -------------------------------------------------------------

const ANCHOR = /:\/\/|@/gu;
const HOST = String.raw`(?:[${W}\-]+\.)+[${W}]+`;
const URL_HOST = new RegExp(String.raw`${HOST}(?::\p{Nd}+)?`, "uy");
const MAIL_HOST = new RegExp(HOST, "uy");
const ADDRESS_START = new RegExp(String.raw`^[${S}<"'(\[{]$`, "u");
const ADDRESS_END = new RegExp(String.raw`^[${S}>"')\]}]$`, "u");
const SCHEME_CHAR = /^[A-z]$/u;
const LOCAL_CHAR = new RegExp(String.raw`^[${W}.#$%&'*+\/=!?^` + "`" + String.raw`\{\|\}~\-]$`, "u");

// A scheme or "www.", then everything up to the last character that is not punctuation.
const COMMON_ADDRESS = new RegExp([
  String.raw`(?<![${W}])(?:[A-Za-z][A-Za-z\d+.\-]{0,30}:\/\/|[Ww]{3}\.)[^${S}<>"'“”’«»]*[^${S}<>"'“”’«»\p{P}]\/?`,
  // The bounds keep failed matches linear.
  String.raw`(?<![${W}.%+\-])[\p{L}\p{Nd}][${W}.%+\-]{0,63}@(?:[\p{L}\p{Nd}\-]{1,63}\.){1,8}\p{L}{2,}`,
].join("|"), "gu");

/** Finds addresses as people write them: without a scheme, or before punctuation. */
function* findCommonAddresses(text: string): Generator<[start: number, end: number]> {
  for (const match of text.matchAll(COMMON_ADDRESS)) yield [match.index, match.index + match[0].length];
}

/**
 * Finds the spans that segtok's `web_tokenizer` keeps whole. Its single pattern
 * can take quadratic time, so this looks for the "://" and "@" that every match
 * must contain and extends each of them in both directions.
 */
function* findAddresses(text: string): Generator<[start: number, end: number]> {
  let position = 0;
  const findPathEnd = nextMatch(text, new RegExp(String.raw`[?#${S}'">)\]\}]`, "gu"));
  const findQueryEnd = nextMatch(text, new RegExp(String.raw`[#${S}'">)\]\}]`, "gu"));
  const findFragmentEnd = nextMatch(text, new RegExp(String.raw`[${S}'">)\]\}]`, "gu"));
  const findAt = nextMatch(text, /@/gu);

  const endsAddress = (index: number): boolean => index === text.length || ADDRESS_END.test(text[index]!);
  const matchUrlRest = (from: number): number => {
    URL_HOST.lastIndex = from;
    if (!URL_HOST.test(text)) return -1;
    let end = URL_HOST.lastIndex;
    if (text[end] === "/") end = findPathEnd(end + 1);
    if (text[end] === "?" && findQueryEnd(end + 1) > end + 1) end = findQueryEnd(end + 1);
    if (text[end] === "#" && findFragmentEnd(end + 1) > end + 1) end = findFragmentEnd(end + 1);
    return endsAddress(end) ? end : -1;
  };
  // segtok's user part runs to the next "@", even across spaces. Many schemes
  // can share that "@", so remember its result.
  let userAt = -1;
  let userEnd = -1;

  for (const anchor of text.matchAll(ANCHOR)) {
    const index = anchor.index;
    if (index < position) continue;
    const isUrl = anchor[0] === "://";
    const allowed = isUrl ? SCHEME_CHAR : LOCAL_CHAR;
    let start = -1;
    for (let cursor = index; cursor > position;) {
      const low = text.charCodeAt(cursor - 1);
      const width = low >= 0xdc00 && low <= 0xdfff && cursor - 1 > position ? 2 : 1;
      if (!allowed.test(text.slice(cursor - width, cursor))) break;
      cursor -= width;
      if (cursor === 0 || ADDRESS_START.test(text[cursor - 1]!)) start = cursor;
    }
    if (start < 0) continue;

    let end = -1;
    if (isUrl) {
      const from = index + 3;
      const at = findAt(from);
      if (at > from && at < text.length) {
        if (at !== userAt) {
          userAt = at;
          userEnd = matchUrlRest(at + 1);
        }
        end = userEnd;
      }
      if (end < 0) end = matchUrlRest(from);
    } else {
      MAIL_HOST.lastIndex = index + 1;
      if (MAIL_HOST.test(text) && endsAddress(MAIL_HOST.lastIndex)) end = MAIL_HOST.lastIndex;
    }
    if (end < 0) continue;
    yield [start, end];
    position = end;
  }
}

/** Returns the next match at or after an index, or the text length. Reuses the last scan. */
function nextMatch(text: string, pattern: RegExp): (from: number) => number {
  let scannedFrom = 0;
  let found = -1;
  return (from) => {
    if (found < 0 || from < scannedFrom || from > found) {
      pattern.lastIndex = from;
      found = pattern.exec(text)?.index ?? text.length;
      scannedFrom = from;
    }
    return found;
  };
}
