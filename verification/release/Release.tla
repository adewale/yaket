---- MODULE Release ----
\* scripts/release-manual.ts at 5fd61c6. One version, one maintainer retrying
\* in the same checkout, an optional concurrent source edit, and gh installed.
\* No external registry/tag writers or manual repairs. Start after successful
\* preflight and verification. PushFirst is exclusively a negative control.
\* Run everystate -json Release.tla here. For each other Release*.cfg,
\* run everystate -json -config FILE.cfg Release.tla to reproduce a failure.
EXTENDS Naturals
CONSTANTS MaxFailures, AllowEdit, PushFirst
VARIABLES phase, localTag, changed, registry, remoteTag, failures
vars == <<phase, localTag, changed, registry, remoteTag, failures>>

Init ==
  /\ phase = "verified" /\ failures = 0
  /\ localTag = FALSE /\ changed = FALSE /\ registry = "empty" /\ remoteTag = FALSE

\* Line 30: git tag -a fixes the commit but leaves the worktree writable.
Tag ==
  /\ phase = "verified"
  /\ localTag' = TRUE
  /\ phase' = IF PushFirst THEN "pushMain" ELSE "publish"
  /\ UNCHANGED <<changed, registry, remoteTag, failures>>

\* External edit to a packaged source after tagging and before prepack.
Edit ==
  /\ AllowEdit /\ phase = "publish" /\ ~changed
  /\ changed' = TRUE
  /\ UNCHANGED <<phase, localTag, registry, remoteTag, failures>>

\* Line 34: npm accepts the worktree build. Arrival of the reply is separate.
Publish ==
  /\ phase = "publish"
  /\ registry' = IF changed THEN "different" ELSE "tagged"
  /\ phase' = "awaitAck"
  /\ UNCHANGED <<localTag, changed, remoteTag, failures>>

\* Lines 34 and 44-49: spawnSync reports successful completion.
Acknowledge ==
  /\ phase = "awaitAck"
  /\ phase' = IF PushFirst THEN "github" ELSE "pushMain"
  /\ UNCHANGED <<localTag, changed, registry, remoteTag, failures>>

\* Line 35: the ordinary main push succeeds without changing the target.
PushMain ==
  /\ phase = "pushMain" /\ phase' = "pushTag"
  /\ UNCHANGED <<localTag, changed, registry, remoteTag, failures>>

\* Line 36: remote tag appears, triggering independent release validation.
PushTag ==
  /\ phase = "pushTag" /\ remoteTag' = TRUE
  /\ phase' = IF PushFirst THEN "publish" ELSE "github"
  /\ UNCHANGED <<localTag, changed, registry, failures>>

\* Line 39: gh release create --verify-tag.
CreateRelease ==
  /\ phase = "github" /\ remoteTag /\ phase' = "released"
  /\ UNCHANGED <<localTag, changed, registry, remoteTag, failures>>

\* Lines 44-49 and 67-70: crash or operation failure before the next effect.
\* Failing at awaitAck loses a successful registry reply; at pushMain this
\* includes a rejected push. Completed side effects survive the failure.
Fail ==
  /\ phase \in {"verified", "publish", "awaitAck", "pushMain", "pushTag", "github"}
  /\ failures < MaxFailures
  /\ failures' = failures + 1 /\ phase' = "failed"
  /\ UNCHANGED <<localTag, changed, registry, remoteTag>>

\* Lines 10-30: a fresh invocation rejects a dirty tree or an existing tag.
\* A clean, tag-free retry is assumed to pass all other checks again.
Retry ==
  /\ phase = "failed"
  /\ phase' = IF changed \/ localTag THEN "blocked" ELSE "verified"
  /\ UNCHANGED <<localTag, changed, registry, remoteTag, failures>>

Next == Tag \/ Edit \/ Publish \/ Acknowledge \/ PushMain \/ PushTag
        \/ CreateRelease \/ Fail \/ Retry
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)

TypeOK ==
  /\ phase \in {"verified", "publish", "awaitAck", "pushMain", "pushTag",
                "github", "released", "failed", "blocked"}
  /\ registry \in {"empty", "tagged", "different"} /\ failures \in 0..MaxFailures
  /\ localTag \in BOOLEAN /\ changed \in BOOLEAN /\ remoteTag \in BOOLEAN

NpmFirst == remoteTag => registry # "empty"
ReleaseHasTag == phase = "released" => remoteTag
ExactCommit == registry # "different"
CleanRetry == phase = "blocked" => registry # "empty"
Terminates == <>(phase \in {"released", "blocked"})
PublishedEventuallyTagged == (registry # "empty") ~> remoteTag
====
