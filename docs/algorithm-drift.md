# Differences from Python YAKE

The [multilingual benchmark](benchmarks/multilingual.md) compares the complete
returned lists for 32 documents in nine languages with Python YAKE at
`f7944f645106d8c37c6999a1ba66d222f215a151`. All 350 positions matched,
including the first 40 on the long Portuguese fixture. This result is specific
to those documents and options. The [dataset benchmark](benchmarks/inspec-semeval.md)
shows differences on unseen English text.

## Tokenization and normalization

`src/segtok.ts` ports the sentence and word splitting rules of `segtok`, which
Python YAKE uses. `test/segtok-parity.test.ts` compares sentences, tokens and
tags with Python on generated text. Quirks are kept on purpose. For example,
`J. K. Rowling` is split after a lowercase word, `www.foo.com/bar` is split at
the slash, and a curly `n’t` can be a keyword. Three limits remain.

- Yaket decodes numeric character references and the HTML 4 entities. Python
  also decodes about 2,000 rarer HTML 5 names.
- A chemical formula may have at most 100 elements before a subscript. The
  limit prevents quadratic time on crafted text.
- Characters added to Unicode after the version Python uses can be classified
  differently.

Python YAKE replaces every newline with a space before it splits. A heading
then runs into the text below it, so `Edge Runtimes`, a blank line and
`Cloudflare deploys workers` give the keyword `Edge Runtimes Cloudflare`.
Yaket ends a sentence at a blank line and before a line that starts with a
capital A to Z. Replace newlines with spaces to get Python's result.

Results preserve the first observed surface form in `keyword` and use
`normalizedKeyword` for matching. Explicit stopwords take precedence over
the term index's trailing-s rule.

Yaket trims bundled stopword entries. Python retains the trailing space in
the Italian entry for `città`. The default rankings match on the capital-city
fixture but the largest absolute score difference is about 0.00836.
The live Python test also supplies the raw Italian lines to compare scores
under identical rules. The score tolerance for matched inputs is 1e-12.

## Scoring and ranking

Yaket sorts by increasing finite score and then by insertion order on exact
ties. Logarithms are rounded to the nearest binary64 value and squared
deviations are added in NumPy's order, so that near ties also rank as in Python.

Two numerical safeguards deliberately differ from upstream behavior in
degenerate configurations.

- If selected features provide a zero denominator, the single-term score
  uses a denominator of one. The selected numerator features still apply.
- A co-occurrence window can count the same neighbor more than once per
  occurrence. Each conditional probability is capped at one. Interior
  stopword penalties can consume at most the additive one in the phrase
  denominator. This avoids negative scores for wide windows or phrases
  with several interior stopwords.

A nonfinite score from a custom strategy or from composition raises an error.
The built-in formula uses floating-point arithmetic. Extreme phrase lengths
or custom magnitudes may still reach its numerical limits.

## Deduplication

Yaket compares Unicode code points. Combining sequences and joined emoji can
span several code points. Application-specific grapheme or normalization
policies belong in a custom strategy. Levenshtein distance is exact, even
for very unequal lengths. Python's optimized paths may short-circuit.
The default `seqm` algorithm has heuristic filters. Differential tests cover
representative and generated pairs. New discrepancies should be reproduced
with deduplication both enabled and disabled to isolate their cause.

Compare keyword overlap, exact rank and score error separately. Agreement
with a reference extractor measures compatibility. Precision against
independent annotations measures a different property.
