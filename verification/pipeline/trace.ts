// Run with node --import tsx verification/pipeline/trace.ts <model>.
// Each line captures a real step, omitting unobservable model variables.
import { createSimilarityCache, extractFromDocumentStream, sequenceSimilarity } from "../../src/index.js";

function observe(action: string, state: Record<string, unknown>, params?: string[]): void {
  process.stdout.write(JSON.stringify({ action, state, params }) + "\n");
}

async function traceOptions(): Promise<void> {
  async function* source() {
    for (const [index, language] of ["en", "de", "en"].entries()) {
      yield { id: String(index), language, body: "Alpha beta gamma." };
    }
  }

  const options = { n: 1, top: 1 };
  const counts: number[] = [];
  for await (const result of extractFromDocumentStream(source(), options)) {
    counts.push(result.keywords.length);
    observe("Process", { top: options.top, counts }, [result.language]);
    if (counts.length === 1) {
      options.top = 2;
      observe("Edit", { top: options.top });
    }
  }
}

function traceSimilarity(): void {
  const cache = createSimilarityCache({ maxSize: 2 });
  for (const key of ["A", "B", "A", "C"]) {
    sequenceSimilarity(key, key, cache);
    // Each pair has identical one-letter operands. Preserve Map iteration order.
    const keys = [...cache.sequence.keys()].map((pair) => pair[0]!);
    observe("Access", { cache: keys }, [key]);
  }
}

async function traceStream(): Promise<void> {
  async function* source() {
    for (const id of ["1", "2", "3"]) {
      observe("Dispatch", { phase: "pulling" });
      yield { id, body: "Alpha beta gamma." };
    }
  }
  const stream = extractFromDocumentStream(source(), {
    afterExtractKeywords(keywords, { document }) {
      // Last synchronous hook before yield. The next pull may start before
      // the consumer's promise callback runs, so record the final replies too.
      observe("Yield", { delivered: Number(document.id) });
      return keywords;
    },
  });
  const requests: string[] = [];
  const replies: number[] = [];
  // Queue all requests without waiting for the first pull to settle.
  await Promise.all(["next", "next", "return", "next"].map(async (op) => {
    requests.push(op);
    observe("Queue", { requests }, [op]);
    const reply = await (op === "next" ? stream.next() : stream.return(undefined));
    replies.push(reply.done ? 0 : Number(reply.value.id));
    if (reply.done) observe("Dispatch", { replies });
  }));
}

switch (process.argv[2]) {
  case "Options": await traceOptions(); break;
  case "Similarity": traceSimilarity(); break;
  case "Stream": await traceStream(); break;
  default: throw new Error("Choose a pipeline model (Options, Similarity or Stream).");
}
