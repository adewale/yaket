# Komoroske Benchmark

- Source archive ID: `1xRiCqpy3LMAgEsHdX-IA23j6nUISdT5nAJmtKbk9wNA`
- Source archive URL: https://raw.githubusercontent.com/adewale/bobbin/6eae3217c4b83cb88567c8fca1d51aae0cf03883/data/raw/1xRiCqpy3LMAgEsHdX-IA23j6nUISdT5nAJmtKbk9wNA.html
- Episode date: `2026-04-06` (from raw heading `4/6/26`)
- Corpus episodes used for TF-IDF: 25
- Target episode length: 24390 characters

## Runtime

Yaket and Python YAKE time a single extraction after warmup, excluding interpreter startup and IPC.
TF-IDF also builds the corpus index. The timings are illustrative and vary between runs.

| System | Duration (ms) | Notes |
|---|---:|---|
| Yaket | 111.53 | ok |
| Bobbin | 144.85 | ok |
| TF-IDF | 205.97 | ok |
| Python YAKE | 253.70 | ok |

## Top Keywords

### Yaket

| Rank | Keyword | Score |
|---:|---|---:|
| 1 | llms | 0.015474 |
| 2 | human | 0.015622 |
| 3 | things | 0.017533 |
| 4 | api | 0.021311 |
| 5 | loop | 0.022730 |
| 6 | software | 0.023045 |
| 7 | humans | 0.023433 |
| 8 | agent | 0.025631 |
| 9 | agent swarms | 0.028081 |
| 10 | agents | 0.028479 |

### Bobbin Baseline

| Rank | Keyword | Score |
|---:|---|---:|
| 1 | thing llms know | 0.033487 |
| 2 | one thing llms | 0.036923 |
| 3 | human intelligence tokens | 0.042725 |
| 4 | need one dimension | 0.044826 |
| 5 | loop means | 0.059860 |
| 6 | theres now energy | 0.061237 |
| 7 | less given llms | 0.063671 |
| 8 | software gets created | 0.071308 |
| 9 | cognitive labor means | 0.081899 |
| 10 | leading one agent | 0.083544 |

### TF-IDF Baseline

| Rank | Keyword | Score |
|---:|---|---:|
| 1 | llms | 18.000000 |
| 2 | fruit | 15.891952 |
| 3 | human | 15.588311 |
| 4 | software | 15.588311 |
| 5 | api | 15.500463 |
| 6 | loop | 15.171703 |
| 7 | intelligence tokens | 14.259797 |
| 8 | lumber | 14.259797 |
| 9 | things | 14.000000 |
| 10 | surface | 13.873118 |

### Python YAKE

| Rank | Keyword | Score |
|---:|---|---:|
| 1 | llms | 0.015673 |
| 2 | human | 0.015908 |
| 3 | things | 0.017773 |
| 4 | api | 0.021475 |
| 5 | loop | 0.023059 |
| 6 | software | 0.023376 |
| 7 | humans | 0.023862 |
| 8 | ’re | 0.024207 |
| 9 | agent | 0.025981 |
| 10 | agents | 0.028868 |

## Overlap

| Comparison | Top-10 Overlap with Python | Shared Keywords |
|---|---:|---|
| Yaket | 9 | agent, agents, api, human, humans, llms, loop, software, things |
| Bobbin baseline | 0 |  |
| TF-IDF | 6 | api, human, llms, loop, software, things |

## Notes

- Yaket is best judged primarily by closeness to Python YAKE plus downstream Bobbin topic quality.
- The TF-IDF baseline uses the same stopword list and up-to-3-gram candidate generation for a cleaner comparison.
- The Bobbin baseline is derived from the original `src/services/yake.ts` implementation.