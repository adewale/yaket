import { featureEnabled, type FeatureName } from "./features.js";
import { SingleWord } from "./SingleWord.js";
import { STOPWORD_WEIGHT } from "./utils.js";

type CandidateTerm = [tag: string, word: string, term: SingleWord | null];
type NormalizedCandidateTerm = [tag: string, word: string, term: SingleWord | null, normalizedWord?: string];

export class ComposedWord {
  readonly tags = new Set<string>();
  // Most candidates occur in a single sentence and never reach the output.
  // Keep that first ID inline until a second sentence or a public read.
  #locations: number | number[] | undefined;
  readonly kw: string;
  readonly uniqueKw: string;
  readonly size: number;
  readonly terms: SingleWord[];
  readonly startOrEndStopwords: boolean;
  order = 0;

  tf = 0;
  integrity = 1;
  h = 1;

  /**
   * Creates a composed-word candidate from token-tag-term tuples. With
   * `boundPenalties`, interior stopwords cannot make the score zero or negative.
   */
  constructor(terms: NormalizedCandidateTerm[], private readonly boundPenalties = false) {
    if (terms.length === 0 || !terms.some(([, , term]) => term != null)) {
      throw new TypeError("ComposedWord requires at least one candidate term that exists in the document term index");
    }

    this.tags.add(terms.map(([tag]) => tag).join(""));
    this.kw = terms.map(([, word]) => word).join(" ");
    this.uniqueKw = terms.map(([, word, , normalizedWord]) => normalizedWord ?? word.toLowerCase()).join(" ");
    this.size = terms.length;
    this.terms = terms.map(([, , term]) => term).filter((term): term is SingleWord => term != null);
    this.startOrEndStopwords = this.terms[0]!.stopword || this.terms[this.terms.length - 1]!.stopword;
  }

  /** Distinct sentences containing this entire candidate, in document order. */
  get sentenceIds(): number[] {
    if (!Array.isArray(this.#locations)) {
      this.#locations = this.#locations === undefined ? [] : [this.#locations];
    }
    return this.#locations;
  }

  /** @internal Called when the document records a validated sentence ID. */
  recordSentence(id: number): void {
    const ids = this.#locations;
    if (ids === undefined) {
      this.#locations = id;
    } else if (typeof ids === "number") {
      if (id !== ids) this.#locations = id < ids ? [id, ids] : [ids, id];
    } else {
      // Generation is ordered. A caller replaying an earlier mention may
      // need to insert it in the middle of the list.
      const last = ids.at(-1);
      if (last == null || id > last) {
        ids.push(id);
      } else if (id < last) {
        const index = ids.findIndex((existing) => existing >= id);
        if (ids[index] !== id) ids.splice(index, 0, id);
      }
    }
  }

  /**
   * Merges tag information from another occurrence of the same candidate.
   */
  updateCand(candidate: ComposedWord): void {
    for (const tag of candidate.tags) {
      this.tags.add(tag);
    }
  }

  /**
   * Checks whether the candidate is valid for ranking.
   */
  isValid(): boolean {
    let validTag = false;

    for (const tag of this.tags) {
      validTag = validTag || (!tag.includes("u") && !tag.includes("d"));
    }

    return validTag && !this.startOrEndStopwords;
  }

  /**
   * Computes the final YAKE multi-word score.
   */
  updateH(features?: readonly FeatureName[] | null, isVirtual = this.tf === 0): void {
    this.h = this.computeH(features, isVirtual);
  }

  /** Calculate without publishing the score until a scoring pass succeeds. */
  computeH(features?: readonly FeatureName[] | null, isVirtual = this.tf === 0): number {
    let sumH = 0;
    let prodH = 1;
    const limit = this.boundPenalties ? 1 : Infinity;
    let remainingOffset = limit;

    for (let index = 0; index < this.terms.length; index += 1) {
      const termBase = this.terms[index]!;

      if (!termBase.stopword) {
        sumH += termBase.h;
        prodH *= termBase.h;
        continue;
      }

      if (STOPWORD_WEIGHT === "bi") {
        // A wider window can count the same neighbor more than once per
        // occurrence. Bound each conditional probability individually.
        const left = this.terms[index - 1];
        const right = this.terms[index + 1];
        const probT1 = left?.tf ? Math.min(limit, termBase.g.getWeight(left.id, termBase.id) / left.tf) : 0;
        const probT2 = right?.tf ? Math.min(limit, termBase.g.getWeight(termBase.id, right.id) / right.tf) : 0;
        const penalty = 1 - probT1 * probT2;
        prodH *= 1 + penalty;

        // Multiple stopwords can exhaust the +1 in the denominator. Never
        // subtract from the content words' positive contribution.
        const deduction = Math.min(remainingOffset, penalty);
        sumH -= deduction;
        remainingOffset -= deduction;
      }
    }

    let tfUsed = 1;
    if (featureEnabled(features, "KPF")) {
      tfUsed = this.tf;
    }

    if (isVirtual) {
      const tfs = this.terms.map((term) => term.tf);
      tfUsed = tfs.length === 0 ? 1 : tfs.reduce((sum, value) => sum + value, 0) / tfs.length;
    }

    const denominator = (sumH + 1) * tfUsed;
    // NumPy gives infinity here. This finite value also ranks last.
    if (denominator === 0 && prodH > 0 && !this.boundPenalties) return Number.MAX_VALUE;
    const score = prodH / denominator;
    if (!Number.isFinite(score)) {
      throw new RangeError("Composed keyword score must be finite. Check term scores and frequencies.");
    }
    return score;
  }
}

export type { CandidateTerm, NormalizedCandidateTerm };
