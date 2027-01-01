---- MODULE Options ----
\* src/document.ts snapshotOptions and processDocument. One operation, two languages,
\* no explicit stopwords. Every document has at least two available keywords.
EXTENDS Naturals, Sequences
CONSTANTS Snapshot, Documents
VARIABLES top, cached, counts
vars == <<top, cached, counts>>
Languages == {"en", "de"}
Init == /\ top = 1 /\ cached = [l \in Languages |-> 0] /\ counts = <<>>

\* Caller changes options.top between pulls, or afterExtractKeywords changes
\* the options after the extractor used its previously captured limit.
Edit ==
  /\ top = 1 /\ Len(counts) > 0 /\ Len(counts) < Documents
  /\ top' = 2 /\ UNCHANGED <<cached, counts>>

\* processDocument reuses the first extractor for this language.
\* A new KeywordExtractor copies current top unless options were snapshotted.
Process(lang) ==
  /\ Len(counts) < Documents
  /\ LET used == IF cached[lang] # 0 THEN cached[lang] ELSE IF Snapshot THEN 1 ELSE top
     IN /\ cached' = [cached EXCEPT ![lang] = used]
        /\ counts' = Append(counts, used)
  /\ UNCHANGED top

Next == Edit \/ (\E lang \in Languages : Process(lang))
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK ==
  /\ top \in 1..2 /\ cached \in [Languages -> 0..2]
  /\ Len(counts) <= Documents /\ \A i \in 1..Len(counts) : counts[i] \in 1..2
\* Under either consistent snapshot or live updates, a single increase to
\* top cannot give the old limit again after the new one has already applied.
NoRollback == \A i \in 2..Len(counts) : counts[i-1] <= counts[i]
SnapshotLimit == \A i \in 1..Len(counts) : counts[i] = 1
Completed == <>(Len(counts) = Documents)
====
