import { ComposedWord } from "./ComposedWord.js";
import { parseYakeOptions, type YakeConfig } from "./config.js";
import { DataCore } from "./DataCore.js";
import type { FeatureName } from "./features.js";
import type { CandidateFilterInput, CandidateNormalizer, KeywordResult, KeywordScorer, Lemmatizer, MultiWordScorer, SentenceSplitter, SimilarityStrategy, SingleWordScorer, StopwordProvider, TextProcessor, Tokenizer } from "./strategies.js";
import { defaultStopwordProvider } from "./strategies.js";
import { jaroSimilarity, Levenshtein, levenshteinSimilarity, sequenceSimilarity, type SimilarityCache } from "./similarity.js";
import { splitSentences as defaultSplitSentences, tokenizeWords as defaultTokenizeWords } from "./utils.js";

type DedupFunction = (cand1: string, cand2: string) => number;

/**
 * Public configuration for Yaket extraction.
 *
 * Only canonical camelCase names are accepted. The legacy snake_case aliases
 * (`lan`, `dedup_lim`, `dedup_func`, `windowsSize`, `window_size`) and the
 * `extract_keywords()` method that mirrored Python YAKE were removed in 0.6.
 */
export interface YakeOptions {
  language?: string;
  n?: number;
  dedupLim?: number;
  dedupFunc?: string;
  windowSize?: number;
  top?: number;
  features?: readonly FeatureName[] | null;
  stopwords?: Iterable<string>;
  textProcessor?: TextProcessor;
  sentenceSplitter?: SentenceSplitter;
  tokenizer?: Tokenizer;
  stopwordProvider?: StopwordProvider;
  dedupStrategy?: SimilarityStrategy | DedupFunction;
  similarityCache?: SimilarityCache;
  lemmatizer?: Lemmatizer;
  candidateNormalizer?: CandidateNormalizer;
  singleWordScorer?: SingleWordScorer;
  multiWordScorer?: MultiWordScorer;
  keywordScorer?: KeywordScorer | ((candidates: KeywordResult[]) => KeywordResult[]);
  candidateFilter?: (candidate: CandidateFilterInput) => boolean;
}

/**
 * Import-compatible alias for the public option type.
 *
 * In 0.6 this is structurally identical to `YakeOptions`; the alias keeps
 * existing `import { KeywordExtractorOptions } from "..."` declarations
 * compiling. It is NOT backwards-compatible at the value level — the
 * legacy snake_case keys (`lan`, `dedup_lim`, `dedup_func`, `windowsSize`,
 * `window_size`) are rejected at construction time. See
 * `docs/migration-bobbin-0.6.md`.
 */
export type KeywordExtractorOptions = YakeOptions;

/**
 * Tuple form of the simplified YAKE output.
 */
export type KeywordScore = [keyword: string, score: number];

export class KeywordExtractor {
  readonly config: YakeConfig;
  readonly stopwordSet: Set<string>;
  readonly textProcessor: TextProcessor | undefined;
  readonly lemmatizer: Lemmatizer | null;
  readonly candidateNormalizer: CandidateNormalizer | null;
  readonly singleWordScorer: SingleWordScorer | null;
  readonly multiWordScorer: MultiWordScorer | null;
  readonly keywordScorer: ((candidates: KeywordResult[]) => KeywordResult[]) | null;
  readonly candidateFilter: ((candidate: CandidateFilterInput) => boolean) | undefined;
  readonly similarityCache: SimilarityCache | null;
  private readonly dedupFunction: DedupFunction;

  /**
   * Creates a reusable keyword extractor with normalized options.
   */
  constructor(options: KeywordExtractorOptions = {}) {
    const parsedConfig = parseYakeOptions(options);
    if (!parsedConfig.ok) {
      throw new TypeError(parsedConfig.error.message);
    }

    if (typeof options.lemmatizer === "string") {
      throw new TypeError("String lemmatizer backends such as 'spacy' or 'nltk' are not implemented in Yaket; provide a hook object with a lemmatize() method instead.");
    }

    this.config = parsedConfig.value;

    this.textProcessor = composeTextProcessor(options.textProcessor, options.sentenceSplitter, options.tokenizer);
    this.lemmatizer = options.lemmatizer ?? null;
    this.candidateNormalizer = options.candidateNormalizer ?? null;
    this.singleWordScorer = options.singleWordScorer ?? null;
    this.multiWordScorer = options.multiWordScorer ?? null;
    this.keywordScorer = options.keywordScorer == null ? null : getKeywordScorer(options.keywordScorer);
    this.candidateFilter = options.candidateFilter;
    this.similarityCache = options.similarityCache ?? null;
    this.stopwordSet = options.stopwords == null
      ? (options.stopwordProvider ?? defaultStopwordProvider).load(this.config.language)
      : new Set([...options.stopwords].map((value) => value.toLowerCase()));
    this.dedupFunction = options.dedupStrategy == null
      ? this.getDedupFunction(this.config.dedupFunc)
      : getStrategyFunction(options.dedupStrategy);
  }

  /**
   * Levenshtein-based dedup similarity.
   */
  levs(cand1: string, cand2: string): number {
    return this.runWithSimilarityCache(levenshteinSimilarity, cand1, cand2);
  }

  /**
   * Sequence-style dedup similarity that approximates upstream YAKE's optimized path.
   */
  seqm(cand1: string, cand2: string): number {
    return this.runWithSimilarityCache(sequenceSimilarity, cand1, cand2);
  }

  /**
   * Jaro-based dedup similarity.
   */
  jaro(cand1: string, cand2: string): number {
    return this.runWithSimilarityCache(jaroSimilarity, cand1, cand2);
  }

  /**
   * Extracts simplified keyword-score tuples.
   */
  extractKeywords(text: string | null | undefined): KeywordScore[] {
    return this.extractKeywordDetails(text).map((item) => [item.keyword, item.score]);
  }

  /**
   * Extracts richer keyword records with normalized forms and metadata.
   */
  extractKeywordDetails(text: string | null | undefined): KeywordResult[] {
    if (!text) {
      return [];
    }

    const core = new DataCore(text, this.stopwordSet, {
      windowSize: this.config.windowSize,
      n: this.config.n,
      textProcessor: this.textProcessor,
      lemmatizer: this.lemmatizer,
      candidateNormalizer: this.candidateNormalizer,
      singleWordScorer: this.singleWordScorer,
      multiWordScorer: this.multiWordScorer,
      language: this.config.language,
    });

    core.buildSingleTermsFeatures(this.config.features);
    core.buildMultTermsFeatures(this.config.features);

    const candidates = [...core.candidates.values()]
      .filter((candidate) => candidate.isValid())
      .sort((left, right) => compareCandidates(left, right));

    // Filters and scorers see the full ranked list as before. Otherwise the
    // result records and sentence ID copies are needed only for the winners.
    if (this.candidateFilter == null && this.keywordScorer == null) {
      return this.select(candidates, (candidate) => candidate.uniqueKw).map(toKeywordResult);
    }

    const candidateDetails = candidates
      .map((candidate) => toKeywordResult(candidate))
      .filter((candidate) => this.candidateFilter?.(candidate) ?? true);
    const scoredCandidateDetails = this.keywordScorer == null ? candidateDetails : this.keywordScorer(candidateDetails);

    return this.select(scoredCandidateDetails, (candidate) => candidate.normalizedKeyword);
  }

  private select<T>(candidates: T[], key: (candidate: T) => string): T[] {
    if (this.config.dedupLim >= 1) {
      return candidates.slice(0, this.config.top);
    }

    const resultSet: T[] = [];
    for (const candidate of candidates) {
      let shouldAdd = true;

      for (const selected of resultSet) {
        if (this.dedupFunction(key(candidate), key(selected)) > this.config.dedupLim) {
          shouldAdd = false;
          break;
        }
      }

      if (shouldAdd) {
        resultSet.push(candidate);
      }

      if (resultSet.length === this.config.top) {
        break;
      }
    }

    return resultSet;
  }

  private runWithSimilarityCache(helper: (cand1: string, cand2: string, cache?: SimilarityCache) => number, cand1: string, cand2: string): number {
    return this.similarityCache == null
      ? helper(cand1, cand2)
      : helper(cand1, cand2, this.similarityCache);
  }

  private getDedupFunction(funcName: string): DedupFunction {
    switch (funcName) {
      case "jaro":
        return this.jaro.bind(this);
      case "seqm":
        return this.seqm.bind(this);
      case "levs":
        return this.levs.bind(this);
      default:
        // Unreachable: VALID_DEDUP_FUNC_NAMES guard rules out everything else.
        throw new TypeError(`Unreachable dedupFunc dispatch for "${funcName}"`);
    }
  }
}

/**
 * One-shot helper for tuple-style extraction.
 */
export function extractKeywords(text: string, options: KeywordExtractorOptions = {}): KeywordScore[] {
  return new KeywordExtractor(options).extractKeywords(text);
}

/**
 * Short alias for `extractKeywords()`.
 */
export function extract(text: string, options: KeywordExtractorOptions = {}): KeywordScore[] {
  return extractKeywords(text, options);
}

/**
 * One-shot helper for detailed extraction.
 */
export function extractKeywordDetails(text: string, options: KeywordExtractorOptions = {}): KeywordResult[] {
  return new KeywordExtractor(options).extractKeywordDetails(text);
}

/**
 * Factory helper for reusable extractors.
 */
export function createKeywordExtractor(options: KeywordExtractorOptions = {}): KeywordExtractor {
  return new KeywordExtractor(options);
}

export { Levenshtein };

function getStrategyFunction(strategy: SimilarityStrategy | DedupFunction): DedupFunction {
  return typeof strategy === "function" ? strategy : strategy.compare.bind(strategy);
}

function composeTextProcessor(
  textProcessor: TextProcessor | undefined,
  sentenceSplitter: SentenceSplitter | undefined,
  tokenizer: Tokenizer | undefined,
): TextProcessor | undefined {
  if (sentenceSplitter == null && tokenizer == null) {
    return textProcessor;
  }

  // Default to bundled behavior when only one half is overridden, or when only
  // a TextProcessor is provided alongside one of the granular interfaces.
  return {
    splitSentences: sentenceSplitter != null
      ? (text) => sentenceSplitter.split(text)
      : textProcessor != null
        ? (text) => textProcessor.splitSentences(text)
        : (text) => defaultSplitSentences(text),
    tokenizeWords: tokenizer != null
      ? (text) => tokenizer.tokenize(text)
      : textProcessor != null
        ? (text) => textProcessor.tokenizeWords(text)
        : (text) => defaultTokenizeWords(text),
  };
}

function getKeywordScorer(strategy: KeywordScorer | ((candidates: KeywordResult[]) => KeywordResult[])): (candidates: KeywordResult[]) => KeywordResult[] {
  return typeof strategy === "function" ? strategy : strategy.score.bind(strategy);
}

function toKeywordResult(candidate: ComposedWord): KeywordResult {
  return {
    keyword: candidate.kw,
    normalizedKeyword: candidate.uniqueKw,
    score: candidate.h,
    ngramSize: candidate.size,
    occurrences: candidate.tf,
    sentenceIds: candidate.sentenceIds.slice(),
  };
}

interface ComparableCandidate {
  readonly uniqueKw: string;
  readonly size: number;
  readonly h: number;
  readonly order: number;
}

/** @internal */
export function compareCandidates(left: ComparableCandidate, right: ComparableCandidate): number {
  const scoreDelta = left.h - right.h;
  if (Math.abs(scoreDelta) > 1e-15) {
    return scoreDelta;
  }

  if (isSlidingNgramTie(left, right)) {
    return right.order - left.order;
  }

  return left.order - right.order;
}

/** @internal */
export function isSlidingNgramTie(left: ComparableCandidate, right: ComparableCandidate): boolean {
  if (left.size !== right.size || left.size < 3) {
    return false;
  }

  const leftWords = left.uniqueKw.split(" ");
  const rightWords = right.uniqueKw.split(" ");
  if (leftWords.length !== rightWords.length || leftWords.length < 3) {
    return false;
  }

  const leftTail = leftWords.slice(1).join(" ");
  const rightHead = rightWords.slice(0, -1).join(" ");
  const rightTail = rightWords.slice(1).join(" ");
  const leftHead = leftWords.slice(0, -1).join(" ");

  return leftTail === rightHead || rightTail === leftHead;
}
