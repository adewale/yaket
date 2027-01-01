# Pipeline state checks

The baseline at `5fd61c6` exposed two counterexamples. The default configurations
model the fixes in this change. Run these commands from `verification/pipeline`
with Everystate 0.4.14 on PATH.

```sh
everystate -json Stream.tla
everystate -json Options.tla
everystate -json Similarity.tla
```

| Model | Bound and observable promise | Distinct states |
| --- | --- | ---: |
| Stream | Four queued calls and up to two source items. Replies follow source order, return closes the stream, and pending calls eventually settle if pulls and cleanup finish. | 291 |
| Options | Three documents, two languages, one optional increase of top from 1 to 2. Each extractor uses the same initial options. | 17 |
| Similarity | Three distinct keys and a two-entry map. Hits refresh recency, misses evict the least recently used key when full, and clear empties the map. | 10 |

## Controls

The first three commands should report invariant violations (exit 12).
The last should report a liveness violation (exit 13).

```sh
everystate -json -config OptionsBroken.cfg Options.tla
everystate -json -config SimilarityBroken.cfg Similarity.tla
everystate -json -config StreamBroken.cfg Stream.tla
everystate -json -config StreamBlocked.cfg Stream.tla
```

- **Options** models `processDocument` and `snapshotOptions` in `src/document.ts`.
  On the baseline, processing English, editing top, then processing German and
  English gave counts 1, 2, 1 without an explicit stopword override. The fixed
  trace gives 1, 1, 1. This assumes enough candidates to fill either limit.
  Snapshotting covers option fields, features and stopword values. Stateful
  strategy objects and metadata remain shared. The identity guard for id
  and title is checked separately in `test/document-properties.test.ts`.
- **Similarity** models `getCached` and `setBoundedCache` in `src/similarity.ts`.
  Reads A, B, A, C formerly left B and C in the map. They now leave A and C.
  One map represents each independent similarity cache, excluding external
  writes to the exposed maps and the computation of similarity scores.
- **Stream** models ordinary calls to `extractFromDocumentStream` in
  `src/document.ts`. Two next calls, return, then next yielded items 1 and 2
  followed by two done replies. Ignoring return allows another yield.
  Without progress from the source, a pending pull can block queued return.
  The model abstracts successful cleanup into dispatch, and treats a pull or
  hook failure as terminal. It excludes throwing cleanup, explicit throw calls
  and reentrant hooks.

## Replay observations from TypeScript

With the project's Node dependencies installed, run the following from
`verification/pipeline`. The generator writes the stream of observations
to a temporary file for each model.

```sh
trace=$(mktemp)
for model in Options Similarity Stream; do
  node --import tsx trace.ts "$model" > "$trace" &&
    everystate conform -json -trace "$trace" "$model.tla" || exit 1
done
rm "$trace"
```

The TypeScript traces for these examples matched all 4, 4 and 10 observations
respectively with `everystate conform`. At baseline the two cache traces also
triggered their respective invariants. Finite traces check safety on those
runs. Liveness relies on the bounded models and stated fairness assumptions.
