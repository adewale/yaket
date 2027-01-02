import { ComposedWord } from "./ComposedWord.js";
import { parseYakeOptions, type YakeConfig } from "./config.js";
import { DataCore } from "./DataCore.js";
import { featureEnabled, type FeatureName } from "./features.js";
import type { CandidateFilterInput, CandidateNormalizer, KeywordResult, KeywordScorer, Lemmatizer, MultiWordScorer, SentenceSplitter, SimilarityStrategy, SingleWordScorer, StopwordProvider, TextProcessor, Tokenizer } from "./strategies.js";
import { defaultStopwordProvider, improvedTextProcessor } from "./strategies.js";
import { jaroSimilarity, Levenshtein, levenshteinSimilarity, sequenceSimilarity, type SimilarityCache } from "./similarity.js";
import { improvedStopwordProvider, stopwordValues } from "./stopwords.js";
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
  /**
   * Fixes known problems of Python YAKE, such as headings that run into the
   * text below. Off by default, so that results match Python. See
   * `docs/improvements.md` for each fix and the example behind it.
   */
  improvements?: boolean;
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
  private readonly joinLines: boolean;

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

    const { improvements } = this.config;
    // Python YAKE reads the text as one line. A custom splitter still gets paragraphs.
    this.joinLines = !improvements && options.textProcessor == null && options.sentenceSplitter == null;
    this.textProcessor = composeTextProcessor(
      options.textProcessor ?? (improvements ? improvedTextProcessor : undefined), options.sentenceSplitter, options.tokenizer,
    );
    this.lemmatizer = options.lemmatizer ?? null;
    this.candidateNormalizer = options.candidateNormalizer ?? null;
    this.singleWordScorer = options.singleWordScorer ?? null;
    this.multiWordScorer = options.multiWordScorer ?? null;
    this.keywordScorer = options.keywordScorer == null ? null : getKeywordScorer(options.keywordScorer);
    this.candidateFilter = options.candidateFilter;
    this.similarityCache = options.similarityCache ?? null;
    this.stopwordSet = options.stopwords == null
      ? (options.stopwordProvider ?? (improvements ? improvedStopwordProvider : defaultStopwordProvider)).load(this.config.language)
      : new Set(stopwordValues(options.stopwords).map((value) => value.toLowerCase()));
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

    const core = new DataCore(this.joinLines ? text.replaceAll("\n", " ") : text, this.stopwordSet, {
      windowSize: this.config.windowSize,
      n: this.config.n,
      textProcessor: this.textProcessor,
      lemmatizer: this.lemmatizer,
      candidateNormalizer: this.candidateNormalizer,
      singleWordScorer: this.singleWordScorer,
      multiWordScorer: this.multiWordScorer,
      language: this.config.language,
      improvements: this.config.improvements,
    });

    core.buildSingleTermsFeatures(this.config.features);
    if (!this.config.improvements && this.singleWordScorer == null && dividesByZero(core, this.config.features)) {
      return [];
    }
    core.buildMultTermsFeatures(this.config.features);

    const candidates = [...core.candidates.values()]
      .filter((candidate) => candidate.isValid())
      .sort(compareCandidates);

    // Filters and scorers see the full ranked list as before. Otherwise the
    // result records and sentence ID copies are needed only for the winners.
    if (this.candidateFilter == null && this.keywordScorer == null) {
      return this.format(this.select(candidates, (candidate) => candidate.uniqueKw).map(toKeywordResult));
    }

    const candidateDetails = candidates
      .map((candidate) => toKeywordResult(candidate))
      .filter((candidate) => this.candidateFilter?.(candidate) ?? true);
    const scoredCandidateDetails = this.keywordScorer == null ? candidateDetails : this.keywordScorer(candidateDetails);

    if (scoredCandidateDetails.some((candidate) => !Number.isFinite(candidate.score))) {
      throw new RangeError("candidateFilter and keywordScorer must preserve finite scores");
    }
    return this.format(this.select(scoredCandidateDetails, (candidate) => candidate.normalizedKeyword));
  }

  /** Python returns lowercase keywords when deduplication is off. */
  private format(results: KeywordResult[]): KeywordResult[] {
    return this.config.improvements || this.config.dedupLim < 1
      ? results
      : results.map((result) => ({ ...result, keyword: result.keyword.toLowerCase() }));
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
  const compare = typeof strategy === "function" ? strategy : strategy.compare.bind(strategy);
  return (left, right) => {
    const score = compare(left, right);
    if (!Number.isFinite(score)) {
      throw new RangeError("dedupStrategy must return a finite similarity score");
    }
    return score;
  };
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

/**
 * Whether Python's term score would divide by zero. It then logs a warning and
 * returns no keywords.
 */
function dividesByZero(core: DataCore, features: readonly FeatureName[] | null): boolean {
  return !featureEnabled(features, "wfreq") && !featureEnabled(features, "wspread")
    && [...core.terms.values()].some((term) => term.wcase === 0);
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

/** @internal */
export function compareCandidates(left: Pick<ComposedWord, "h" | "order">, right: Pick<ComposedWord, "h" | "order">): number {
  // Pairwise tolerances and overlap-based reversals can form comparison cycles.
  return left.h - right.h || left.order - right.order;
}
