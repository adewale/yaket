# Multilingual benchmark

Yaket matched **350/350 keywords** and **350/350 positions** against Python YAKE `f7944f645106d8c37c6999a1ba66d222f215a151`.
The [corpus](../../test/fixtures/multilingual.ts) contains 32 documents in 9 languages. It uses up to three words per keyword, default deduplication and the top ten results except for the longer Portuguese sample, which uses forty.

Both systems use their default stopwords. The Italian capital-city sample has a score difference because Python retains a trailing space in the stopword entry for `città` and Yaket trims it.

The prefix counts uninterrupted matches starting at rank one. The last column compares scores for shared keywords regardless of rank.

| Document | Language | Shared keywords | Same rank | Prefix | Max absolute score difference |
|---|---|---:|---:|---:|---:|
| de-ai-paragraph | de | 10/10 | 10/10 | 10 | 2.78e-17 |
| de-edge-runtime | de | 10/10 | 10/10 | 10 | 0.00e+0 |
| de-capital-city | de | 10/10 | 10/10 | 10 | 5.55e-17 |
| fr-ai-paragraph | fr | 10/10 | 10/10 | 10 | 1.39e-17 |
| fr-capital-city | fr | 10/10 | 10/10 | 10 | 5.55e-17 |
| fr-pipelines | fr | 10/10 | 10/10 | 10 | 2.78e-17 |
| es-ai-paragraph | es | 10/10 | 10/10 | 10 | 2.78e-17 |
| es-capital-city | es | 10/10 | 10/10 | 10 | 0.00e+0 |
| es-cloud-platform | es | 10/10 | 10/10 | 10 | 5.55e-17 |
| it-ai-paragraph | it | 10/10 | 10/10 | 10 | 1.39e-17 |
| it-capital-city | it | 10/10 | 10/10 | 10 | 8.36e-3 |
| it-indexing | it | 10/10 | 10/10 | 10 | 6.94e-18 |
| pt-ai-paragraph | pt | 10/10 | 10/10 | 10 | 2.78e-17 |
| pt-capital-city | pt | 10/10 | 10/10 | 10 | 1.39e-17 |
| pt-pipelines | pt | 10/10 | 10/10 | 10 | 0.00e+0 |
| nl-ai-paragraph | nl | 10/10 | 10/10 | 10 | 2.78e-17 |
| nl-capital-city | nl | 10/10 | 10/10 | 10 | 1.11e-16 |
| nl-pipelines | nl | 10/10 | 10/10 | 10 | 0.00e+0 |
| ru-ai-paragraph | ru | 10/10 | 10/10 | 10 | 1.39e-17 |
| ru-capital-city | ru | 10/10 | 10/10 | 10 | 0.00e+0 |
| ru-data-platforms | ru | 10/10 | 10/10 | 10 | 0.00e+0 |
| en-benchmark | en | 10/10 | 10/10 | 10 | 2.78e-17 |
| de-benchmark | de | 10/10 | 10/10 | 10 | 6.94e-18 |
| es-benchmark | es | 10/10 | 10/10 | 10 | 1.11e-16 |
| fr-benchmark | fr | 10/10 | 10/10 | 10 | 5.55e-17 |
| it-benchmark | it | 10/10 | 10/10 | 10 | 5.55e-17 |
| pt-benchmark | pt | 10/10 | 10/10 | 10 | 2.78e-17 |
| nl-benchmark | nl | 10/10 | 10/10 | 10 | 8.33e-17 |
| ru-benchmark | ru | 10/10 | 10/10 | 10 | 4.16e-17 |
| ar-benchmark | ar | 10/10 | 10/10 | 10 | 2.08e-17 |
| pt-upstream-n3 | pt | 40/40 | 40/40 | 40 | 8.33e-17 |
| ar-ai-paragraph | ar | 10/10 | 10/10 | 10 | 0.00e+0 |

## Timing

Median across documents, with one timed extraction per input after a warmup. Timings include extractor construction and exclude process startup. Use the core benchmark for repeated measurements.

- Yaket took 2.21 ms per document.
- Python YAKE took 2.35 ms per document.
