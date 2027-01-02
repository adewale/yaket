# Dataset Benchmarks

These benchmark scripts compare Yaket to upstream Python YAKE on standard keyphrase datasets.

- measured at: 2027-01-02T12:48:50.518Z
- Yaket package version: 0.7.0; source checkout, not dist
- Node: v22.24.0; Unicode: 17.0; darwin/arm64; Apple M2 Ultra
- Python YAKE commit: `f7944f645106d8c37c6999a1ba66d222f215a151`
- Python environment: `{"python": "3.12.16", "unicode": "15.0.0", "dependencies": {"numpy": "2.2.6", "segtok": "1.5.11", "regex": "2024.11.6", "jellyfish": "1.2.0", "networkx": "3.4.2"}}`
- options: `{"language":"en","n":3,"top":10,"dedupLim":0.9,"dedupFunc":"seqm","windowSize":1}`; default features and bundled stopwords; improvements disabled
- score comparison: absolute error <= 1e-12, checked on every returned rank

The first test rows are joined with spaces; these are tokenized dataset documents, NOT original raw prose.
Precision uses lowercase exact matches to BIO annotations (no stemming or punctuation normalization).
Overlap ignores case; rank and score comparisons use the original returned keyword spelling.
Both runtimes warm up before timing. Times include extractor construction and extraction, excluding startup and IPC.
Each document is timed once; these environment-dependent means are not a repeated performance study.

## inspec

- source: https://datasets-server.huggingface.co/rows?dataset=midas%2Finspec&config=extraction&split=test&offset=0&length=100
- SHA-256 of parsed examples (id, joined text, deduplicated BIO gold): `f13e22e1249f1c8695eb45b912ecc8cd6db6edf44d500ef79f2fe658406d5fee`
- examples evaluated: 100
- average top-10 overlap with Python YAKE: 10.00
- exact returned rankings: 100/100 documents; 1000/1000 positions
- all ranks and scores within tolerance: 100/100 documents
- maximum rank-aligned absolute score error: 0.000e+0
- Yaket precision@10 against gold keyphrases: 0.206
- Python YAKE precision@10 against gold keyphrases: 0.206
- average Yaket runtime per document (ms): 1.09
- average Python YAKE runtime per document (ms): 3.41

### Discrepancy investigation

No returned keyword, rank, or score discrepancy in these rows. No production fix is indicated by this sample.

### Sample document

- id: 1949
- Yaket top-5: magnetic resonance imaging, monte carlo calculations, measurement systems reports, mcnp input data, vivo measurement systems
- Python top-5: magnetic resonance imaging, monte carlo calculations, measurement systems reports, mcnp input data, vivo measurement systems
- Gold keyphrases: `graphical user interface`, `computation phantoms`, `calibration`, `in vivo measurement systems`, `computational phantoms`, `monte carlo calculations`, `in vivo measurements`, `radionuclides`, `tissues`, `worker`

## semeval2010

- source: https://datasets-server.huggingface.co/rows?dataset=midas%2Fsemeval2010&config=extraction&split=test&offset=0&length=100
- SHA-256 of parsed examples (id, joined text, deduplicated BIO gold): `a87d59da0ccaeeea74e68bb58388d0c773a43699d4b425e8905d8b959b4b08df`
- examples evaluated: 100
- average top-10 overlap with Python YAKE: 10.00
- exact returned rankings: 100/100 documents; 1000/1000 positions
- all ranks and scores within tolerance: 100/100 documents
- maximum rank-aligned absolute score error: 0.000e+0
- Yaket precision@10 against gold keyphrases: 0.107
- Python YAKE precision@10 against gold keyphrases: 0.107
- average Yaket runtime per document (ms): 43.01
- average Python YAKE runtime per document (ms): 159.86

### Discrepancy investigation

No returned keyword, rank, or score discrepancy in these rows. No production fix is indicated by this sample.

### Sample document

- id: C-20
- Yaket top-5: data center, live server migration, data center migration, server migration, data
- Python top-5: data center, live server migration, data center migration, server migration, data
- Gold keyphrases: `data center migration`, `storage replication`, `(lan)`, `lan`, `virtual server,`, `virtual server`, `storage`, `(wan),`, `wan`, `data center migration,`

## Interpretation and reproduction

Earlier reports may use different revisions or row counts; compare recorded inputs, options, and runtimes before attributing drift.
This report checks the full returned top ten, not all candidates. Agreement with Python is compatibility, not annotation quality.
The dataset server is mutable and its response does not pin a repository revision; the parsed-input hash detects changed samples.
These are leading test rows, not a random sample or the entire split; BIO annotations and space-joined punctuation limit generalization to raw prose.
See the [multilingual report](multilingual.md) for separate raw versus punctuation-spaced mixed-script inputs.

```sh
export PATH="/tmp/yaket-python-venv/bin:$PATH"
export YAKET_PYTHONPATH=/tmp/yaket-python-reference
npm run benchmark:datasets:write -- --limit 100
```
