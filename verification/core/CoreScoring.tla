---- MODULE CoreScoring ----
\* One alpha -> beta edge, two terms, one valid phrase.
\* From this directory: everystate -json CoreScoring.tla
\* Mode Fixed includes both mutation paths and automatic rescoring.
\* Other modes replay individual unsafe call sequences from 5fd61c6.
EXTENDS Naturals
CONSTANTS MaxWeight, Mode
VARIABLES phase, weight, cache, singles
vars == <<phase, weight, cache, singles>>
\* cache and singles are the edge weight used for these calculations.
\* Zero means nothing has yet been cached or computed.

\* src/DataCore.ts constructor on "alpha beta".
Init == /\ phase = "Built" /\ weight = 1 /\ cache = 0 /\ singles = 0

\* src/DataCore.ts addCooccur invalidates both incident SingleWord caches.
\* The stored SingleWord.h values survive this update.
AddCooccur ==
    /\ phase # "Composed" /\ weight < MaxWeight
    /\ weight' = weight + 1 /\ phase' = "Edited" /\ cache' = 0
    /\ UNCHANGED singles

\* src/graph.ts incrementEdge called directly on the public core.g.
RawEdge ==
    /\ Mode \in {"Fixed", "RawEdge"} /\ phase # "Composed" /\ weight < MaxWeight
    /\ weight' = weight + 1 /\ phase' = "Edited"
    /\ UNCHANGED <<cache, singles>>

\* src/SingleWord.ts getGraphMetrics compares the graph revision on a
\* cache hit. Here every weight increment is exactly one new revision.
Metrics == IF cache = 0 \/ (Mode = "Fixed" /\ cache # weight) THEN weight ELSE cache

\* src/DataCore.ts buildSingleTermsFeatures, default wrel enabled.
ScoreSingles ==
    /\ phase \in {"Built", "Edited"}
    /\ cache' = Metrics
    /\ singles' = cache' /\ phase' = "Scored"
    /\ UNCHANGED weight

\* src/DataCore.ts buildMultTermsFeatures rescoring and composition form
\* one synchronous call without hooks. Stop at the first composition.
Compose ==
    /\ phase # "Composed"
    /\ (phase = "Scored" \/ Mode \in {"Fixed", "Unordered"} \/
        (Mode = "SkipRefresh" /\ singles # 0))
    /\ phase' = "Composed"
    /\ IF Mode = "Fixed" /\ singles # weight
          THEN (cache' = Metrics /\ singles' = Metrics)
          ELSE UNCHANGED <<cache, singles>>
    /\ UNCHANGED weight

Next == AddCooccur \/ RawEdge \/ ScoreSingles \/ Compose
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK ==
    /\ phase \in {"Built", "Edited", "Scored", "Composed"}
    /\ weight \in 1..MaxWeight /\ cache \in 0..weight /\ singles \in 0..weight
FreshSingles == phase = "Scored" => singles = weight
FreshPhrase == phase = "Composed" => singles = weight
EventuallyComposed == <>(phase = "Composed")
====
