// From the repository root, run:
// node --import tsx verification/core/trace.ts > /tmp/yaket-core.jsonl
// everystate conform -json -trace /tmp/yaket-core.jsonl verification/core/CoreScoring.tla
import { DataCore } from "../../src/index.js";

const core = new DataCore("alpha beta", new Set());
const alpha = core.getTerm("alpha");
const beta = core.getTerm("beta");

function observe(action: string | null, phase: string): void {
  // With just this edge and unit term frequencies, wrel = 1 + 1 / weight.
  // Observe the weight used for scoring separately from the current weight.
  const singles = alpha.h === 0 ? 0 : Math.round(1 / (alpha.wrel - 1));
  const state = { phase, weight: core.g.getWeight(alpha.id, beta.id), singles };
  process.stdout.write(JSON.stringify({ action, state }) + "\n");
}

observe(null, "Built");
core.buildSingleTermsFeatures();
observe("ScoreSingles", "Scored");
core.g.incrementEdge(alpha.id, beta.id);
observe("RawEdge", "Edited");
core.buildSingleTermsFeatures();
observe("ScoreSingles", "Scored");
core.addCooccur(alpha, beta);
observe("AddCooccur", "Edited");
core.buildMultTermsFeatures();
observe("Compose", "Composed");
