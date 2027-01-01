---- MODULE Similarity ----
\* src/similarity.ts getCached and setBoundedCache. One of four independent maps.
\* docs/integrations/pipelines.md:113 describes LRU eviction.
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS Capacity, PromoteHits
VARIABLES cache, recent
vars == <<cache, recent>>
Keys == {"A", "B", "C"}
Members(q) == {q[i] : i \in 1..Len(q)}
Touch(q, key) ==
  LET appended == Append(SelectSeq(q, LAMBDA k : k # key), key)
  IN IF Len(appended) > Capacity THEN Tail(appended) ELSE appended
Init == /\ cache = <<>> /\ recent = <<>>

\* A helper lookup plus setBoundedCache on misses is synchronous.
\* The observer tracks the last Capacity distinct keys by recency.
Access(key) ==
  /\ cache' = IF key \in Members(cache)
               THEN IF PromoteHits THEN Append(SelectSeq(cache, LAMBDA k : k # key), key)
                                   ELSE cache
               ELSE Append(IF Len(cache) >= Capacity THEN Tail(cache) ELSE cache, key)
  /\ recent' = Touch(recent, key)

\* SimilarityCache.clear removes all keys from this map.
Clear == /\ cache' = <<>> /\ recent' = <<>>
Next == Clear \/ (\E key \in Keys : Access(key))
Spec == Init /\ [][Next]_vars
TypeOK == /\ Members(cache) \subseteq Keys /\ Members(recent) \subseteq Keys
Bounded == Len(cache) <= Capacity /\ Len(cache) = Cardinality(Members(cache))
LRUMembers == Members(cache) = Members(recent)
====
