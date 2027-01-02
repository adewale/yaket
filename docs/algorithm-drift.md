# Differences from Python YAKE

The [multilingual benchmark](benchmarks/multilingual.md) compares the complete
returned lists for 32 documents in nine languages with Python YAKE at
`f7944f645106d8c37c6999a1ba66d222f215a151`. All 350 positions matched,
including the first 40 on the long Portuguese fixture. This result is specific
to those documents and options. The [dataset benchmark](benchmarks/inspec-semeval.md)
shows differences on unseen English text.

## Tokenization and normalization

Yaket implements sentence and word splitting in JavaScript. A separate full
stop in `Arquivo.pt . Nesta` stays a separate token. Spaced punctuation,
stable ordering and first-sentence scoring resolved the previously tracked
Portuguese, Arabic and Spanish ranking differences. Disabling deduplication
alone left the Portuguese disagreement in place.

Blank lines separate paragraphs, including a title and a lowercase or non-Latin
body. Unicode decimal digits receive numeric tags. Abbreviations, punctuation,
contractions and mixed scripts outside the corpus can still differ from
`segtok`. Results preserve the first observed surface form in `keyword` and use
`normalizedKeyword` for matching. Explicit stopwords take precedence over
the term index's trailing-s rule.

Yaket treats the curly `n’t` as a stopword, as both systems do for the straight
`n't`. Python can rank it as a keyword. Initials follow `segtok`, except that
Yaket also keeps runs such as `met J. K. Rowling` in one sentence.

Yaket trims bundled stopword entries. Python retains the trailing space in
the Italian entry for `città`. The default rankings match on the capital-city
fixture but the largest absolute score difference is about 0.00836.
The live Python test also supplies the raw Italian lines to compare scores
under identical rules. The score tolerance for matched inputs is 1e-12.

## Scoring and ranking

Yaket sorts by increasing finite score and then by insertion order on exact
ties. The first sentence's position and the casing score of a term occurring
three times use the nearest binary64 value of ln(3). Other runtime rounding differences can still move
nearly tied phrases.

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
