---- MODULE Aggregation ----
\* One normalized candidate key and a fixed number of
\* observations. Run everystate -json Aggregation.tla from this directory.
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS LastSentence, Mentions, SortedInsert
VARIABLES tf, ids, seen
vars == <<tf, ids, seen>>
Sentences == 0..LastSentence

\* src/ComposedWord.ts constructor. seen is an independent reference set.
Init == /\ tf = 0 /\ ids = <<>> /\ seen = {}

\* src/DataCore.ts addOrUpdateComposedWord calls ComposedWord.recordSentence.
\* Abstract both inline and materialized IDs. Insert earlier IDs at their
\* ordered position. Replay.cfg models 5fd61c6's last-only duplicate check.
Insert(s) ==
    LET lower == Cardinality({i \in 1..Len(ids) : ids[i] < s})
    IN IF s \in {ids[i] : i \in 1..Len(ids)} THEN ids
       ELSE SubSeq(ids, 1, lower) \o <<s>> \o SubSeq(ids, lower + 1, Len(ids))

Observe(s) ==
    /\ tf < Mentions
    /\ tf' = tf + 1
    /\ ids' = IF SortedInsert THEN Insert(s)
              ELSE IF Len(ids) = 0 THEN <<s>>
              ELSE IF ids[Len(ids)] # s THEN Append(ids, s) ELSE ids
    /\ seen' = seen \cup {s}

Next == \E s \in Sentences : Observe(s)
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK ==
    /\ tf \in 0..Mentions /\ Len(ids) <= tf
    /\ seen \subseteq Sentences /\ \A i \in 1..Len(ids) : ids[i] \in Sentences
ExactLocations ==
    /\ {ids[i] : i \in 1..Len(ids)} = seen
    /\ Len(ids) = Cardinality(seen)
InOrder == \A i \in 2..Len(ids) : ids[i-1] < ids[i]
EventuallyCounted == <>(tf = Mentions)
====
