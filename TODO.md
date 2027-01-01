# Follow-up work

- Extend [the 32-document corpus](docs/benchmarks/multilingual.md) with more
  long-form and mixed-script inputs. Compare raw prose with the spaced
  token reconstruction used for Inspec and SemEval. Investigate remaining
  differences on the annotated datasets and decide how to handle upstream
  stopword whitespace. See [known differences](docs/algorithm-drift.md).
- Run `npm run test:mutation` periodically and triage the surviving changes in
  the scoring and similarity code. Keep the killed-only count separate
  from timeouts. Re-run `npm run test:models` after changing the modeled
  transitions or their assumptions.
- Keep [Bobbin adapter validation](docs/integrations/bobbin.md) current when
  downstream contracts change. See the [0.6 migration guide](docs/migration-bobbin-0.6.md).
- Revisit optional lemma aggregation only when a consumer needs a concrete
  merge policy. See [the evaluation](docs/lemmatization-evaluation.md).
