---- MODULE Rescore ----
\* Run everystate -json Rescore.tla from this directory.
\* One public rescore after a successful run. A hook either returns 2
\* for the next term or fails before assignment. No hook side effects.
EXTENDS Naturals
CONSTANTS Terms, Staged
VARIABLES scores, cursor, phase
vars == <<scores, cursor, phase>>

\* Round one of DataCore.buildSingleTermsFeatures scored all terms 1.
Init ==
    /\ scores = [i \in 1..Terms |-> 1]
    /\ cursor = 1 /\ phase = "Scoring"

\* src/DataCore.ts scoreBatch stages one value per call. The final write
\* loop cannot interleave with a hook. Throw.cfg models 5fd61c6's eager writes.
WriteTerm ==
    /\ phase = "Scoring"
    /\ scores' = IF ~Staged THEN [scores EXCEPT ![cursor] = 2]
                 ELSE IF cursor = Terms THEN [i \in 1..Terms |-> 2] ELSE scores
    /\ cursor' = cursor + 1
    /\ phase' = IF cursor = Terms THEN "Done" ELSE "Scoring"

\* The scorer throws, or finiteScore rejects the returned value.
Fail ==
    /\ phase = "Scoring"
    /\ phase' = "Failed" /\ UNCHANGED <<scores, cursor>>

Next == WriteTerm \/ Fail
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK ==
    /\ scores \in [1..Terms -> {1, 2}]
    /\ cursor \in 1..(Terms + 1)
    /\ phase \in {"Scoring", "Done", "Failed"}
\* A desirable all-or-nothing contract for callers retaining DataCore.
AtomicReturn ==
    /\ (phase = "Failed" => \A i \in 1..Terms : scores[i] = 1)
    /\ (phase = "Done" => \A i \in 1..Terms : scores[i] = 2)
EventuallyReturned == <>(phase # "Scoring")
====
