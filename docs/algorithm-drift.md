# Differences from Python YAKE

The [multilingual benchmark](benchmarks/multilingual.md) compares the complete
returned lists for 39 documents in nine languages with Python YAKE at
`f7944f645106d8c37c6999a1ba66d222f215a151`. All 570 positions and scores
matched (absolute score tolerance 1e-12), including the first 40 on the long
Portuguese fixture, the first 40 on a 10,523-character mixed-script English
field report, and thirty each on six medium-length mixed-script inputs. Three
raw documents have independently pinned punctuation-spaced counterparts;
agreement with Python for each input does not imply equality between the two forms.

The refreshed [dataset benchmark](benchmarks/inspec-semeval.md) also matched all
2,000 returned positions and scores on the first 100 Inspec and 100 SemEval test
rows. The old 50-row overlap figures (9.74 and 9.14) are stale: a current 50-row
rerun matched 10.00 on both datasets. No remaining discrepancy was reproduced in
these samples, so no production fix is proposed from this investigation. Short
[frozen dataset excerpts](../test/fixtures/dataset-regressions.ts) retain exact
score ties, abbreviation handling, and space-joined punctuation as regression
coverage. This does not establish which historical change resolved each old
mismatch or prove parity on the complete splits.

These results are specific to the recorded runtimes, inputs, and options.
Dataset rows contain space-joined tokens, not original raw prose. The reports
record Python/Node/Unicode/dependency versions and the dataset input hashes;
annotations measure extraction quality separately from Python compatibility.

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
