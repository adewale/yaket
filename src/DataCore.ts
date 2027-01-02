import { ComposedWord, type NormalizedCandidateTerm } from "./ComposedWord.js";
import { DEFAULT_YAKE_OPTIONS } from "./defaults.js";
import type { FeatureName } from "./features.js";
import { DirectedGraph } from "./graph.js";
import { SingleWord } from "./SingleWord.js";
import type { CandidateNormalizer, Lemmatizer, MultiWordScorer, SingleWordScorer, TextProcessor } from "./strategies.js";
import { defaultTextProcessor, improvedTextProcessor } from "./strategies.js";
import { DEFAULT_EXCLUDE, getTag, isDetachedSuffix, preFilter } from "./utils.js";

type BlockWord = [tag: string, word: string, term: SingleWord, normalizedWord: string];

interface DataCoreConfig {
  windowSize?: number;
  n?: number;
  tagsToDiscard?: Set<string>;
  exclude?: ReadonlySet<string>;
  textProcessor?: TextProcessor | undefined;
  lemmatizer?: Lemmatizer | null;
  candidateNormalizer?: CandidateNormalizer | null;
  singleWordScorer?: SingleWordScorer | null;
  multiWordScorer?: MultiWordScorer | null;
  language?: string;
  improvements?: boolean;
}

export class DataCore {
  readonly exclude: ReadonlySet<string>;
  readonly tagsToDiscard: Set<string>;
  readonly stopwordSet: Set<string>;
  readonly g = new DirectedGraph();
  readonly terms = new Map<string, SingleWord>();
  readonly candidates = new Map<string, ComposedWord>();
  readonly sentencesObj: BlockWord[][][] = [];
  readonly sentencesStr: string[][] = [];
  readonly freqNs: Record<number, number> = {};
  readonly textProcessor: TextProcessor;
  readonly lemmatizer: Lemmatizer | null;
  readonly candidateNormalizer: CandidateNormalizer | null;
  readonly singleWordScorer: SingleWordScorer | null;
  readonly multiWordScorer: MultiWordScorer | null;
  readonly language: string;
  readonly improvements: boolean;

  numberOfSentences = 0;
  numberOfWords = 0;

  private candidateOrder = 0;
  private scoredRevision: number | undefined;
  private termFeatures: readonly FeatureName[] | null | undefined;
  private scoring = false;

  /**
   * Builds document state used by the YAKE scoring pipeline.
   */
  constructor(text: string, stopwordSet: Set<string>, config: DataCoreConfig = {}) {
    const n = config.n ?? DEFAULT_YAKE_OPTIONS.n;
    this.exclude = config.exclude ?? DEFAULT_EXCLUDE;
    this.tagsToDiscard = config.tagsToDiscard ?? new Set(["u", "d"]);
    this.stopwordSet = stopwordSet;
    this.improvements = config.improvements ?? false;
    this.textProcessor = config.textProcessor ?? (this.improvements ? improvedTextProcessor : defaultTextProcessor);
    this.lemmatizer = config.lemmatizer ?? null;
    this.candidateNormalizer = config.candidateNormalizer ?? null;
    this.singleWordScorer = config.singleWordScorer ?? null;
    this.multiWordScorer = config.multiWordScorer ?? null;
    this.language = config.language ?? DEFAULT_YAKE_OPTIONS.language;

    this.build(text, config.windowSize ?? DEFAULT_YAKE_OPTIONS.windowSize, n);
  }

  /**
   * Returns the YAKE tag for a token at a given position.
   */
  getTag(word: string, index: number): string {
    return getTag(word, index, this.exclude);
  }

  /**
   * Builds a composed-word candidate from raw text.
   */
  buildCandidate(candidateString: string): ComposedWord {
    const candidate = this.tryBuildCandidate(candidateString);
    if (candidate == null) {
      throw new TypeError("Cannot build a candidate that has no terms in the document term index");
    }

    return candidate;
  }

  /**
   * Builds a composed-word candidate from raw text, or returns null when the
   * raw text has no terms that exist in this document's term index.
   */
  tryBuildCandidate(candidateString: string): ComposedWord | null {
    const tokenizedWords = this.textProcessor.tokenizeWords(candidateString)
      .filter((token) => token.length > 0 && !isDetachedSuffix(token, this.improvements));

    const candidateTerms: NormalizedCandidateTerm[] = [];
    for (const [index, word] of tokenizedWords.entries()) {
      const normalizedWord = this.normalizeTerm(word);
      const tag = this.getTag(word, index);
      let termObj: SingleWord | null = this.getTerm(normalizedWord, false, true);

      if (termObj.tf === 0) {
        termObj = null;
      }

      candidateTerms.push([tag, word, termObj, normalizedWord]);
    }

    if (!candidateTerms.some(([, , term]) => term != null)) {
      return null;
    }

    return new ComposedWord(candidateTerms, this.improvements);
  }

  /**
   * Computes single-word YAKE features.
   */
  buildSingleTermsFeatures(features?: readonly FeatureName[] | null): void {
    this.assertIdle();
    // maxTf includes stopwords. The mean and standard deviation exclude them.
    let maxTf = 0;
    let totalTf = 0;
    let count = 0;
    for (const term of this.terms.values()) {
      maxTf = Math.max(maxTf, term.tf);
      if (!term.stopword) {
        totalTf += term.tf;
        count += 1;
      }
    }
    if (count === 0) {
      this.scoredRevision = this.g.revision;
      this.termFeatures = features == null ? features : [...features];
      return;
    }

    const avgTf = totalTf / count;
    const squaredDeviations: number[] = [];
    for (const term of this.terms.values()) {
      if (!term.stopword) {
        squaredDeviations.push((term.tf - avgTf) ** 2);
      }
    }
    const stdTf = Math.sqrt(pairwiseSum(squaredDeviations) / count);

    const context = features === undefined
      ? { maxTf, avgTf, stdTf, numberOfSentences: this.numberOfSentences }
      : { maxTf, avgTf, stdTf, numberOfSentences: this.numberOfSentences, features };

    const scorer = this.singleWordScorer;
    if (scorer) {
      this.scoreBatch(this.terms.values(), (term) => finiteScore(scorer.score(term, context), "singleWordScorer"));
    } else {
      for (const term of this.terms.values()) {
        term.updateH(context, features);
      }
    }
    this.scoredRevision = this.g.revision;
    this.termFeatures = features == null ? features : [...features];
  }

  /**
   * Computes multi-word YAKE features.
   */
  buildMultTermsFeatures(features?: readonly FeatureName[] | null): void {
    this.assertIdle();
    if (this.scoredRevision !== this.g.revision) {
      this.buildSingleTermsFeatures(this.scoredRevision == null ? features : this.termFeatures);
    }
    const scorer = this.multiWordScorer;
    if (scorer || this.singleWordScorer) {
      const candidates = [...this.candidates.values()].filter((candidate) => candidate.isValid());
      this.scoreBatch(candidates, (candidate) => scorer
        ? finiteScore(scorer.score(candidate, features === undefined ? {} : { features }), "multiWordScorer")
        : candidate.computeH(features));
      return;
    }
    for (const candidate of this.candidates.values()) {
      if (candidate.isValid()) {
        candidate.updateH(features);
      }
    }
  }

  /** A failed hook must not leave earlier items with the next round's scores. */
  private scoreBatch<T extends { h: number }>(items: Iterable<T>, score: (item: T) => number): void {
    const revision = this.g.revision;
    const pending: Array<[T, number]> = [];
    this.scoring = true;
    try {
      for (const item of items) {
        // A hook can call updateH to obtain the built-in score. Restore the
        // old score even if it then throws, until the whole pass succeeds.
        const previous = item.h;
        try {
          pending.push([item, score(item)]);
        } finally {
          item.h = previous;
        }
        if (this.g.revision !== revision) {
          throw new Error("The co-occurrence graph changed during scoring.");
        }
      }
      for (const [item, value] of pending) {
        item.h = value;
      }
    } finally {
      this.scoring = false;
    }
  }

  private assertIdle(): void {
    if (this.scoring) {
      throw new Error("Cannot modify or rescore DataCore from a scoring hook.");
    }
  }

  /**
   * Retrieves or creates the internal term representation for a token.
   */
  getTerm(strWord: string, saveNonSeen = true, normalized = false): SingleWord {
    let uniqueTerm = normalized ? strWord.toLowerCase() : this.normalizeTerm(strWord);
    if (this.improvements) uniqueTerm = uniqueTerm.replaceAll("’", "'");
    const isExplicitStopword = this.stopwordSet.has(uniqueTerm);
    // In Python, the stopword "does" and the noun "doe" share a term, and the
    // first of them decides whether both count as stopwords.
    if (uniqueTerm.endsWith("s") && !(this.improvements && isExplicitStopword) && [...uniqueTerm].length > 3) {
      uniqueTerm = uniqueTerm.slice(0, -1);
    }

    const existing = this.terms.get(uniqueTerm);
    if (existing != null) {
      return existing;
    }

    let simpleUniqueTerm = uniqueTerm;
    for (const punctuation of this.exclude) {
      simpleUniqueTerm = simpleUniqueTerm.replaceAll(punctuation, "");
    }

    const isStopword = isExplicitStopword || this.stopwordSet.has(uniqueTerm) || [...simpleUniqueTerm].length < 3;
    const term = new SingleWord(uniqueTerm, this.terms.size, this.g);
    term.stopword = isStopword;

    if (saveNonSeen) {
      this.assertIdle();
      this.g.addNode(term.id);
      this.terms.set(uniqueTerm, term);
    }

    return term;
  }

  addCooccur(leftTerm: SingleWord, rightTerm: SingleWord): void {
    this.assertIdle();
    this.g.incrementEdge(leftTerm.id, rightTerm.id);
    leftTerm.invalidateGraphCache();
    rightTerm.invalidateGraphCache();
  }

  addOrUpdateComposedWord(candidate: ComposedWord, sentenceId?: number): void {
    this.assertIdle();
    if (sentenceId != null && (!Number.isSafeInteger(sentenceId) || sentenceId < 0)) {
      throw new RangeError("sentenceId must be a non-negative safe integer.");
    }
    const existing = this.candidates.get(candidate.uniqueKw);

    if (existing == null) {
      candidate.order = this.candidateOrder;
      this.candidateOrder += 1;
      this.candidates.set(candidate.uniqueKw, candidate);
    } else {
      existing.updateCand(candidate);
    }

    const stored = existing ?? candidate;
    stored.tf += 1;
    if (sentenceId != null) stored.recordSentence(sentenceId);
  }

  private build(text: string, windowSize: number, n: number): void {
    const filtered = preFilter(text);
    for (const sentence of this.textProcessor.splitSentences(filtered)) {
      const tokens = this.textProcessor.tokenizeWords(sentence).filter((token) => token.length > 0);
      // As upstream, a sentence that only holds dropped tokens still counts.
      if (tokens.length > 0) {
        this.sentencesStr.push(tokens.filter((token) => !isDetachedSuffix(token, this.improvements)));
      }
    }

    this.numberOfSentences = this.sentencesStr.length;
    // A configured maximum can far exceed the text. No candidate can
    // cross a sentence, so allocate counters only for feasible lengths.
    const longest = this.sentencesStr.reduce((max, tokens) => Math.max(max, tokens.length), 0);
    for (let size = 1; size <= Math.min(n, longest); size++) this.freqNs[size] = 0;

    let posText = 0;
    for (const [sentenceId, sentence] of this.sentencesStr.entries()) {
      posText = this.processSentence(sentence, sentenceId, posText, windowSize, n);
    }

    this.numberOfWords = posText;
  }

  private processSentence(sentence: string[], sentenceId: number, posText: number, windowSize: number, n: number): number {
    const sentenceObjAux: BlockWord[][] = [];
    let blockOfWordObj: BlockWord[] = [];

    for (const [posSent, word] of sentence.entries()) {
      if ([...word].every((char) => this.exclude.has(char))) {
        if (blockOfWordObj.length > 0) {
          sentenceObjAux.push(blockOfWordObj);
          blockOfWordObj = [];
        }
        continue;
      }

      posText = this.processWord(word, posText, sentenceId, posSent, blockOfWordObj, windowSize, n);
    }

    if (blockOfWordObj.length > 0) {
      sentenceObjAux.push(blockOfWordObj);
    }

    if (sentenceObjAux.length > 0) {
      this.sentencesObj.push(sentenceObjAux);
    }

    return posText;
  }

  private processWord(word: string, posText: number, sentenceId: number, posSent: number, blockOfWordObj: BlockWord[], windowSize: number, n: number): number {
    const normalizedWord = this.normalizeTerm(word);
    const tag = this.getTag(word, posSent);
    const termObj = this.getTerm(normalizedWord, true, true);

    termObj.addOccur(tag, sentenceId, posSent, posText);
    posText += 1;

    if (!this.tagsToDiscard.has(tag)) {
      this.updateCooccurrence(blockOfWordObj, termObj, windowSize);
    }

    this.generateCandidates([tag, word], normalizedWord, termObj, blockOfWordObj, n, sentenceId);
    blockOfWordObj.push([tag, word, termObj, normalizedWord]);

    return posText;
  }

  private updateCooccurrence(blockOfWordObj: BlockWord[], termObj: SingleWord, windowSize: number): void {
    const start = Math.max(0, blockOfWordObj.length - windowSize);

    for (let index = start; index < blockOfWordObj.length; index += 1) {
      const blockWord = blockOfWordObj[index]!;
      if (!this.tagsToDiscard.has(blockWord[0])) {
        this.addCooccur(blockWord[2], termObj);
      }
    }
  }

  private generateCandidates(term: [tag: string, word: string], normalizedWord: string, termObj: SingleWord, blockOfWordObj: BlockWord[], n: number, sentenceId: number): void {
    const candidate: NormalizedCandidateTerm[] = [[term[0], term[1], termObj, normalizedWord]];
    this.addOrUpdateComposedWord(new ComposedWord(candidate, this.improvements), sentenceId);

    const start = Math.max(0, blockOfWordObj.length - (n - 1));
    for (let index = blockOfWordObj.length - 1; index >= start; index -= 1) {
      candidate.push(blockOfWordObj[index]!);
      this.freqNs[candidate.length] = (this.freqNs[candidate.length] ?? 0) + 1;
      this.addOrUpdateComposedWord(new ComposedWord([...candidate].reverse(), this.improvements), sentenceId);
    }
  }

  private normalizeTerm(word: string): string {
    let normalized = word.toLowerCase();

    if (this.lemmatizer != null) {
      normalized = this.lemmatizer.lemmatize(normalized, {
        original: word,
        language: this.language,
      }).toLowerCase();
    }

    if (this.candidateNormalizer != null) {
      normalized = this.candidateNormalizer.normalize(normalized, {
        original: word,
        language: this.language,
      }).toLowerCase();
    }

    return normalized;
  }
}

/** Adds in NumPy's order, so that the last bit, which can decide a near tie, agrees with Python. */
function pairwiseSum(values: readonly number[], start = 0, end = values.length): number {
  const count = end - start;
  if (count > 128) {
    const half = Math.floor(count / 2);
    const middle = start + half - (half % 8);
    return pairwiseSum(values, start, middle) + pairwiseSum(values, middle, end);
  }

  let index = start;
  let sum = 0;
  if (count >= 8) {
    const lanes = values.slice(start, start + 8);
    for (index += 8; index + 8 <= end; index += 8) {
      for (let lane = 0; lane < 8; lane += 1) lanes[lane]! += values[index + lane]!;
    }
    const [a, b, c, d, e, f, g, h] = lanes as [number, number, number, number, number, number, number, number];
    sum = ((a + b) + (c + d)) + ((e + f) + (g + h));
  }
  for (; index < end; index += 1) sum += values[index]!;
  return sum;
}

function finiteScore(score: number, hook: "singleWordScorer" | "multiWordScorer"): number {
  if (!Number.isFinite(score)) {
    throw new TypeError(`${hook}.score() must return a finite number.`);
  }
  return score;
}
