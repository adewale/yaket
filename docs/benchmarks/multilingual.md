# Multilingual benchmark

Yaket matched **570/570 keywords** and **570/570 positions** against Python YAKE `f7944f645106d8c37c6999a1ba66d222f215a151`.
The [corpus](../../test/fixtures/multilingual.ts) contains 39 documents in 9 languages. It uses the top ten results for the original short samples, forty for the upstream Portuguese sample and extended English field report, and thirty for each medium-length mixed-script input.

- measured at: 2027-01-02T12:48:49.442Z
- Yaket package version: 0.7.0; source checkout, not dist
- Node: v22.24.0; Unicode: 17.0; darwin/arm64; Apple M2 Ultra
- Python environment: `{"python": "3.12.16", "unicode": "15.0.0", "dependencies": {"numpy": "2.2.6", "segtok": "1.5.11", "regex": "2024.11.6", "jellyfish": "1.2.0", "networkx": "3.4.2"}}`
- options: fixture language and top; n=3, dedupLim=0.9, dedupFunc=seqm, windowSize=1; default features and bundled stopwords; improvements disabled
- live tests require identical returned lists and absolute score error <= 1e-12 at every rank
- the seven new inputs also pin Python scores for offline regression tests

Both systems use the same language option per input; no language detection, translation, or Unicode normalization is applied.

The prefix counts uninterrupted matches starting at rank one. The last column compares scores for shared keywords regardless of rank.

| Document | Language | Shared keywords | Same rank | Prefix | Max absolute score difference |
|---|---|---:|---:|---:|---:|
| en-mixed-observatory-raw | en | 30/30 | 30/30 | 30 | 0.00e+0 |
| en-mixed-observatory-spaced | en | 30/30 | 30/30 | 30 | 0.00e+0 |
| ru-mixed-library-raw | ru | 30/30 | 30/30 | 30 | 0.00e+0 |
| ru-mixed-library-spaced | ru | 30/30 | 30/30 | 30 | 0.00e+0 |
| ar-mixed-water-raw | ar | 30/30 | 30/30 | 30 | 0.00e+0 |
| ar-mixed-water-spaced | ar | 30/30 | 30/30 | 30 | 0.00e+0 |
| en-mixed-estuary-long-raw | en | 40/40 | 40/40 | 40 | 0.00e+0 |
| de-ai-paragraph | de | 10/10 | 10/10 | 10 | 0.00e+0 |
| de-edge-runtime | de | 10/10 | 10/10 | 10 | 0.00e+0 |
| de-capital-city | de | 10/10 | 10/10 | 10 | 0.00e+0 |
| fr-ai-paragraph | fr | 10/10 | 10/10 | 10 | 0.00e+0 |
| fr-capital-city | fr | 10/10 | 10/10 | 10 | 0.00e+0 |
| fr-pipelines | fr | 10/10 | 10/10 | 10 | 0.00e+0 |
| es-ai-paragraph | es | 10/10 | 10/10 | 10 | 0.00e+0 |
| es-capital-city | es | 10/10 | 10/10 | 10 | 0.00e+0 |
| es-cloud-platform | es | 10/10 | 10/10 | 10 | 0.00e+0 |
| it-ai-paragraph | it | 10/10 | 10/10 | 10 | 0.00e+0 |
| it-capital-city | it | 10/10 | 10/10 | 10 | 0.00e+0 |
| it-indexing | it | 10/10 | 10/10 | 10 | 0.00e+0 |
| pt-ai-paragraph | pt | 10/10 | 10/10 | 10 | 0.00e+0 |
| pt-capital-city | pt | 10/10 | 10/10 | 10 | 0.00e+0 |
| pt-pipelines | pt | 10/10 | 10/10 | 10 | 0.00e+0 |
| nl-ai-paragraph | nl | 10/10 | 10/10 | 10 | 0.00e+0 |
| nl-capital-city | nl | 10/10 | 10/10 | 10 | 0.00e+0 |
| nl-pipelines | nl | 10/10 | 10/10 | 10 | 0.00e+0 |
| ru-ai-paragraph | ru | 10/10 | 10/10 | 10 | 0.00e+0 |
| ru-capital-city | ru | 10/10 | 10/10 | 10 | 0.00e+0 |
| ru-data-platforms | ru | 10/10 | 10/10 | 10 | 0.00e+0 |
| en-benchmark | en | 10/10 | 10/10 | 10 | 0.00e+0 |
| de-benchmark | de | 10/10 | 10/10 | 10 | 0.00e+0 |
| es-benchmark | es | 10/10 | 10/10 | 10 | 0.00e+0 |
| fr-benchmark | fr | 10/10 | 10/10 | 10 | 0.00e+0 |
| it-benchmark | it | 10/10 | 10/10 | 10 | 0.00e+0 |
| pt-benchmark | pt | 10/10 | 10/10 | 10 | 0.00e+0 |
| nl-benchmark | nl | 10/10 | 10/10 | 10 | 0.00e+0 |
| ru-benchmark | ru | 10/10 | 10/10 | 10 | 0.00e+0 |
| ar-benchmark | ar | 10/10 | 10/10 | 10 | 0.00e+0 |
| pt-upstream-n3 | pt | 40/40 | 40/40 | 40 | 0.00e+0 |
| ar-ai-paragraph | ar | 10/10 | 10/10 | 10 | 0.00e+0 |

## Raw prose versus punctuation-spaced prose

Three original medium-length documents (English, Russian, Arabic) include Latin, Cyrillic, Arabic, and unsegmented CJK text, repeated terms, accented and combining sequences, and three paragraphs each.
The additional extended English field report is raw prose only: 10,523 UTF-16 code units and 1,525 whitespace-delimited words across distinct survey, laboratory, community, publishing, and interpretation sections. Its top forty provide longer-context scoring and deduplication coverage without repeating identical paragraphs.
Each of the three medium-length raw documents has a separate punctuation-spaced counterpart: surround `. , ; : ! ? ( ) ، ؛ ؟ 。` with spaces, then collapse whitespace. This is a controlled input transformation, not a linguistic tokenizer or a reconstruction of dataset source prose. CJK words receive no internal spaces.
Both forms are independently frozen from Python; they are NOT required to match each other. The table below compares Python outputs across forms, while the main table compares Yaket to Python for each form.

| Pair | Raw/spaced UTF-16 length | Shared keywords | Same rank | Max shared-keyword score change |
|---|---:|---:|---:|---:|
| en-mixed-observatory | 1642/1676 | 10/30 | 0/30 | 1.593e-1 |
| ru-mixed-library | 1601/1630 | 8/30 | 1/30 | 1.007e-1 |
| ar-mixed-water | 1345/1367 | 5/30 | 0/30 | 2.242e-1 |

Matching these examples does not imply general multilingual accuracy or CJK word segmentation. The corpus covers only these returned prefixes, languages, and options, not all candidates or possible scripts. Dataset compatibility and precision against annotations are measured [separately](inspec-semeval.md).

## Timing

Median across documents, with one timed extraction per input after a warmup. Timings include extractor construction and exclude process startup. Use the core benchmark for repeated measurements.

- Yaket took 0.27 ms per document.
- Python YAKE took 1.02 ms per document.

## Reproduce

The Python checkout is prepared by scripts/setup-python-parity.sh; dependencies are pinned in scripts/python-parity-requirements.txt. Use an isolated Python environment, not the system interpreter:

```sh
uv venv --python 3.12 --seed /tmp/yaket-python-venv
export PATH="/tmp/yaket-python-venv/bin:$PATH"
export YAKET_PYTHONPATH=/tmp/yaket-python-reference
# Only run setup when the checkout path does not already exist:
bash scripts/setup-python-parity.sh
YAKET_REQUIRE_PYTHON_REFERENCE=1 npm run test:python-parity
npm run benchmark:multilingual:write
```

The benchmark can display frozen ranks when Python is unavailable, but `--write` requires the live oracle. Frozen-only output has no live score measurements and must not be read as current oracle verification.
