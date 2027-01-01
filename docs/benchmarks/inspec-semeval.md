# Dataset Benchmarks

These benchmark scripts compare Yaket to upstream Python YAKE on standard keyphrase datasets.

The first test rows are joined with spaces. Precision uses lowercase exact matches to BIO annotations.
Both runtimes warm up before timing. Times include extractor construction and extraction, excluding startup and IPC.

## inspec

- examples evaluated: 50
- average top-10 overlap with Python YAKE: 9.74
- Yaket precision@10 against gold keyphrases: 0.204
- Python YAKE precision@10 against gold keyphrases: 0.200
- average Yaket runtime per document (ms): 2.21
- average Python YAKE runtime per document (ms): 4.67

### Sample document

- id: 1949
- Yaket top-5: magnetic resonance imaging, monte carlo calculations, measurement systems reports, mcnp input data, vivo measurement systems
- Python top-5: magnetic resonance imaging, monte carlo calculations, measurement systems reports, mcnp input data, vivo measurement systems
- Gold keyphrases: graphical user interface, computation phantoms, calibration, in vivo measurement systems, computational phantoms, monte carlo calculations, in vivo measurements, radionuclides, tissues, worker

## semeval2010

- examples evaluated: 50
- average top-10 overlap with Python YAKE: 9.14
- Yaket precision@10 against gold keyphrases: 0.120
- Python YAKE precision@10 against gold keyphrases: 0.104
- average Yaket runtime per document (ms): 89.86
- average Python YAKE runtime per document (ms): 343.90

### Sample document

- id: C-20
- Yaket top-5: data center, live server migration, data center migration, server migration, data
- Python top-5: data center, live server migration, data center migration, server migration, data
- Gold keyphrases: data center migration, storage replication, (lan), lan, virtual server,, virtual server, storage, (wan),, wan, data center migration,
