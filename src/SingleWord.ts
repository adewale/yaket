import { featureEnabled, type FeatureName } from "./features.js";
import { DirectedGraph } from "./graph.js";

// Correctly rounded ln(3). V8's Math.log(3) can be one ULP low, enough
// to change near ties via first-sentence position or a frequency of three.
function logCount(value: number): number {
  return value === 3 ? 1.0986122886681098 : Math.log(value);
}

interface GraphMetrics {
  revision: number;
  wdr: number;
  wir: number;
  pwr: number;
  wdl: number;
  wil: number;
  pwl: number;
}

interface WordStats {
  maxTf: number;
  avgTf: number;
  stdTf: number;
  numberOfSentences: number;
}

export class SingleWord {
  readonly id: number;
  readonly g: DirectedGraph;
  readonly uniqueTerm: string;
  readonly occurs = new Map<number, Array<[number, number]>>();

  stopword = false;
  h = 0;
  tf = 0;
  tfA = 0;
  tfN = 0;
  wfreq = 0;
  wcase = 0;
  wrel = 1;
  wpos = 1;
  wspread = 0;
  pl = 0;
  pr = 0;

  private graphMetricsCache: GraphMetrics | null = null;

  /**
   * Creates the single-word state holder used during YAKE scoring.
   */
  constructor(unique: string, id: number, graph: DirectedGraph) {
    this.uniqueTerm = unique;
    this.id = id;
    this.g = graph;
  }

  /**
   * Clears cached graph-derived metrics after co-occurrence changes.
   */
  invalidateGraphCache(): void {
    this.graphMetricsCache = null;
  }

  /**
   * Records an occurrence of this term.
   */
  addOccur(tag: string, sentenceId: number, posSent: number, posText: number): void {
    let occurrences = this.occurs.get(sentenceId);
    if (occurrences == null) {
      occurrences = [];
      this.occurs.set(sentenceId, occurrences);
    }

    occurrences.push([posSent, posText]);
    this.tf += 1;
    this.g.recordOccurrence();

    if (tag === "a") {
      this.tfA += 1;
    }

    if (tag === "n") {
      this.tfN += 1;
    }
  }

  /**
   * Computes the final YAKE single-word score.
   */
  updateH(stats: WordStats, features?: readonly FeatureName[] | null): void {
    if (featureEnabled(features, "wrel")) {
      const graphMetrics = this.getGraphMetrics();
      this.pl = graphMetrics.wdl / stats.maxTf;
      this.pr = graphMetrics.wdr / stats.maxTf;
      this.wrel = (0.5 + (graphMetrics.pwl * (this.tf / stats.maxTf))) + (0.5 + (graphMetrics.pwr * (this.tf / stats.maxTf)));
    } else {
      this.pl = 0;
      this.pr = 0;
      this.wrel = 1;
    }

    this.wfreq = featureEnabled(features, "wfreq") ? this.tf / (stats.avgTf + stats.stdTf) : 0;
    this.wspread = featureEnabled(features, "wspread") ? this.occurs.size / stats.numberOfSentences : 0;
    this.wcase = featureEnabled(features, "wcase") ? Math.max(this.tfA, this.tfN) / (1 + logCount(this.tf)) : 0;

    if (featureEnabled(features, "wpos")) {
      const sentenceIds = [...this.occurs.keys()].sort((a, b) => a - b);
      const position = median(sentenceIds);
      this.wpos = Math.log(logCount(3 + position));
    } else {
      this.wpos = 1;
    }

    // A subset can omit all denominator features, or select only casing
    // for an uncased word. Keep the selected numerator features effective.
    const denominator = this.wcase + (this.wfreq / this.wrel) + (this.wspread / this.wrel);
    this.h = (this.wpos * this.wrel) / (denominator === 0 ? 1 : denominator);
  }

  private getGraphMetrics(): GraphMetrics {
    if (this.graphMetricsCache?.revision === this.g.revision) {
      return this.graphMetricsCache;
    }

    const wdr = this.g.outDegree(this.id);
    const wir = this.g.outWeightSum(this.id);
    const pwr = wir === 0 ? 0 : wdr / wir;

    const wdl = this.g.inDegree(this.id);
    const wil = this.g.inWeightSum(this.id);
    const pwl = wil === 0 ? 0 : wdl / wil;

    this.graphMetricsCache = { revision: this.g.revision, wdr, wir, pwr, wdl, wil, pwl };
    return this.graphMetricsCache;
  }
}

function median(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  const mid = Math.floor(values.length / 2);
  if (values.length % 2 === 1) {
    return values[mid]!;
  }

  return (values[mid - 1]! + values[mid]!) / 2;
}
