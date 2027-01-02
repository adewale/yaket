# Follow-up work

The 2027-01-02 pass expanded the [multilingual corpus](docs/benchmarks/multilingual.md)
to 39 inputs/570 positions, added raw/spaced and longer mixed-script coverage,
refreshed 100 rows each of [Inspec and SemEval](docs/benchmarks/inspec-semeval.md),
strengthened [mutation contracts](docs/audits/mutation-testing-2027-01-02.md), and
revalidated [Bobbin's current adapter](docs/integrations/bobbin.md). No remaining
Python ranking or score discrepancy was reproduced in those samples.

- Extend coverage when consumers provide representative long-form or mixed-script
  inputs. The current reports do not prove parity on entire datasets, every
  feature configuration or all Unicode. Preserve default upstream stopword
  whitespace for Python compatibility; use `improvements: true` to trim it.
- Run `npm run test:mutation` periodically and triage survivors without treating
  timeouts as direct kills. Keep the audit's defensive endpoint-scoring and
  externally mutated-term-array limitations visible. Re-run `npm run test:models`
  after changing modeled transitions or assumptions.
- Revisit TypeScript 7 after `typescript-eslint` supports it in the compiler slot;
  do not bypass the current peer conflict. See [dependency triage](docs/audits/dependency-triage-2027-01-02.md).
- Bobbin's owner must choose default versus improved scoring, bump its published
  dependency, review stored keyword changes and run broader adoption validation.
  Keep the adapter checks current as downstream contracts change. See the
  [0.7 integration guide](docs/integrations/bobbin.md).
- Revisit optional lemma aggregation only when a consumer needs a concrete merge
  policy. See [the evaluation](docs/lemmatization-evaluation.md).
