---- MODULE Stream ----
\* src/document.ts extractFromDocumentStream. A single async generator, ordinary
\* promises, one ordered source. Replies 1..Documents identify yields, 0 means done, Documents+1 an error.
EXTENDS Naturals, Sequences
CONSTANTS Calls, Documents, CloseOnReturn
VARIABLES requests, replies, phase, delivered
vars == <<requests, replies, phase, delivered>>
Init ==
  /\ requests = <<>> /\ replies = <<>>
  /\ phase = "idle" /\ delivered = 0

\* Caller invokes next() or return(), even during a pending source.next().
Queue(op) ==
  /\ Len(requests) < Calls
  /\ requests' = Append(requests, op)
  /\ UNCHANGED <<replies, phase, delivered>>

\* JS dispatches the head request. for await pulls exactly once per next.
Dispatch ==
  /\ Len(requests) > Len(replies) /\ phase # "pulling"
  /\ IF phase = "closed" \/ requests[Len(replies)+1] = "return"
        THEN /\ replies' = Append(replies, 0)
             /\ phase' = IF CloseOnReturn THEN "closed" ELSE phase
        ELSE /\ phase' = "pulling" /\ UNCHANGED replies
  /\ UNCHANGED <<requests, delivered>>

\* Source fulfills. Synchronous hooks and extraction run through yield.
Yield ==
  /\ phase = "pulling" /\ delivered < Documents
  /\ replies' = Append(replies, delivered+1) /\ delivered' = delivered+1
  /\ phase' = "idle" /\ UNCHANGED requests

\* Source ends normally or a pull/hook rejects. Further requests see done.
Finish ==
  /\ phase = "pulling"
  /\ replies' \in {Append(replies, 0), Append(replies, Documents+1)}
  /\ phase' = "closed" /\ UNCHANGED <<requests, delivered>>

Pull == Yield \/ Finish
Next == (\E op \in {"next", "return"} : Queue(op)) \/ Dispatch \/ Pull
Spec == Init /\ [][Next]_vars /\ WF_vars(Dispatch) /\ WF_vars(Pull)
BlockedSource == Init /\ [][Next]_vars /\ WF_vars(Dispatch)
TypeOK ==
  /\ phase \in {"idle", "pulling", "closed"} /\ delivered \in 0..Documents
  /\ Len(replies) <= Len(requests) /\ Len(requests) <= Calls
  /\ \A i \in 1..Len(requests) : requests[i] \in {"next", "return"}
  /\ \A i \in 1..Len(replies) : replies[i] \in 0..(Documents+1)
Ordered ==
  /\ \A i \in 1..delivered : replies[i] = i /\ requests[i] = "next"
  /\ \A i \in 1..Len(replies) : requests[i] = "return" =>
       (\A j \in i..Len(replies) : replies[j] = 0)
Drained == <>[](Len(requests) = Len(replies))
====
