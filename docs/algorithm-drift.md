# Differences from Python YAKE

The [multilingual benchmark](benchmarks/multilingual.md) compares the complete
returned lists for 32 documents in nine languages with Python YAKE at
`f7944f645106d8c37c6999a1ba66d222f215a151`. All 350 positions matched,
including the first 40 on the long Portuguese fixture. This result is specific
to those documents and options. The [dataset benchmark](benchmarks/inspec-semeval.md)
shows differences on unseen English text.

Yaket aims to return exactly what Python YAKE returns, mistakes included.
[Improvements](improvements.md) lists the mistakes that `improvements: true`
fixes. This page covers what differs without that option.

## Tokenization and normalization

`src/segtok.ts` ports the sentence and word splitting rules of `segtok`, which
Python YAKE uses. `test/segtok-parity.test.ts` compares sentences, tokens, tags
and keywords with Python on generated text. Three limits remain.

- Yaket decodes numeric character references and the HTML 4 entities. Python
  also decodes about 2,000 rarer HTML 5 names.
- A chemical formula may have at most 100 elements before a subscript. The
  limit prevents quadratic time on crafted text.
- Characters added to Unicode after the version Python uses can be classified
  differently.

Like Python, Yaket replaces every newline with a space before it splits. A
custom `textProcessor` or `sentenceSplitter` still receives the text with its
paragraphs, separated by blank lines.

Results also carry `normalizedKeyword`, which Python does not have.

## Scoring and ranking

Yaket sorts by increasing finite score and then by insertion order on exact
ties. Logarithms are rounded to the nearest binary64 value and squared
deviations are added in NumPy's order, so that near ties also rank as in Python.
The score tolerance in the live tests is 1e-12.

- Where a phrase's denominator is exactly zero, Python scores it as infinity.
  Yaket uses the largest finite number. Both rank last.
- A nonfinite score from a custom strategy or from composition raises an error.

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
