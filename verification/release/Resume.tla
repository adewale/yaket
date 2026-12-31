---- MODULE Resume ----
\* scripts/release-plan.ts release() after 5fd61c6, compared with Release.tla.
\* One target commit and version. "match" means the tag points to the target
\* or the package matches the reproducible tarball's dist.integrity.
\* Fresh release when tag is absent, --resume for a present tag. No external
\* replacements, gh installed, same HEAD already on origin/main on each retry.
\* Retry from a clean checkout. Before tagging, restart the fresh command.
\* Run everystate -json Resume.tla here. For each other Resume*.cfg,
\* run everystate -json -config FILE.cfg Resume.tla to reproduce a failure.
EXTENDS Naturals
CONSTANTS MaxFailures, IsolatedBuild, CheckIntegrity
VARIABLES phase, localTag, registry, remoteTag, github, edited, artifact, failures
vars == <<phase, localTag, registry, remoteTag, github, edited, artifact, failures>>
Values == {"absent", "match", "other"}

Init ==
  /\ phase = "checkTag" /\ failures = 0
  /\ localTag \in Values
  /\ registry \in Values
  /\ github = FALSE /\ remoteTag = FALSE /\ edited = FALSE /\ artifact = "absent"

\* checkedTag() resolves the tag to its commit before deciding to reuse it.
CheckTag ==
  /\ phase = "checkTag"
  /\ phase' = IF localTag = "other" THEN "blocked" ELSE "pack"
  /\ UNCHANGED <<localTag, registry, remoteTag, github, edited, artifact, failures>>

\* A concurrent edit after preflight affects only the original working tree.
Edit ==
  /\ phase = "pack" /\ ~edited /\ edited' = TRUE
  /\ UNCHANGED <<phase, localTag, registry, remoteTag, github, artifact, failures>>

\* Verify and pack a private checkout of the selected commit.
Pack ==
  /\ phase = "pack"
  /\ artifact' = IF IsolatedBuild \/ ~edited THEN "match" ELSE "other"
  /\ phase' = IF localTag = "absent" THEN "tag" ELSE "inspect"
  /\ UNCHANGED <<localTag, registry, remoteTag, github, edited, failures>>

\* git tag -a on the selected commit only when no tag exists.
Tag ==
  /\ phase = "tag" /\ localTag = "absent" /\ localTag' = "match"
  /\ phase' = "inspect"
  /\ UNCHANGED <<registry, remoteTag, github, edited, artifact, failures>>

\* Both paths call npm view. Only a confirmed 404 counts as absent.
Inspect ==
  /\ phase = "inspect"
  /\ phase' = IF registry = "absent" THEN "publish"
              ELSE IF CheckIntegrity /\ registry # artifact THEN "blocked"
              ELSE "push"
  /\ UNCHANGED <<localTag, registry, remoteTag, github, edited, artifact, failures>>

\* npm publish accepts the verified archive; the client can still lose the reply.
Publish ==
  /\ phase = "publish" /\ registry = "absent" /\ registry' = artifact
  /\ phase' = "awaitAck"
  /\ UNCHANGED <<localTag, remoteTag, github, edited, artifact, failures>>

\* Successful npm reply.
Acknowledge ==
  /\ phase = "awaitAck" /\ phase' = "push"
  /\ UNCHANGED <<localTag, registry, remoteTag, github, edited, artifact, failures>>

\* Push tag or confirm that it is already present after an interrupted push.
PushTag ==
  /\ phase = "push" /\ remoteTag' = TRUE /\ phase' = "github"
  /\ UNCHANGED <<localTag, registry, github, edited, artifact, failures>>

\* gh release create --verify-tag succeeds, but its reply may be lost.
CreateRelease ==
  /\ phase = "github" /\ remoteTag /\ ~github
  /\ github' = TRUE /\ phase' = "created"
  /\ UNCHANGED <<localTag, registry, remoteTag, edited, artifact, failures>>

\* Receive the create reply or confirm an existing matching GitHub release.
Finish ==
  /\ phase \in {"github", "created"} /\ github /\ phase' = "released"
  /\ UNCHANGED <<localTag, registry, remoteTag, github, edited, artifact, failures>>

\* A crash discards temporary files, preserving durable local and remote effects.
Fail ==
  /\ phase \notin {"released", "blocked", "failed"} /\ failures < MaxFailures
  /\ phase' = "failed" /\ failures' = failures + 1 /\ artifact' = "absent"
  /\ UNCHANGED <<localTag, registry, remoteTag, github, edited>>

\* The maintainer explicitly retries against the same clean target.
Resume ==
  /\ phase = "failed" /\ phase' = "checkTag" /\ edited' = FALSE
  /\ UNCHANGED <<localTag, registry, remoteTag, github, artifact, failures>>

Next == CheckTag \/ Edit \/ Pack \/ Tag \/ Inspect \/ Publish \/ Acknowledge
        \/ PushTag \/ CreateRelease \/ Finish \/ Fail \/ Resume
Spec == Init /\ [][Next]_vars /\ WF_vars(Next)
TypeOK ==
  /\ phase \in {"checkTag","pack","tag","inspect","publish","awaitAck",
                "push","github","created","released","failed","blocked"}
  /\ localTag \in Values /\ registry \in Values /\ artifact \in Values
  /\ github \in BOOLEAN /\ remoteTag \in BOOLEAN /\ edited \in BOOLEAN /\ failures \in 0..MaxFailures

ExactCommit == phase = "awaitAck" => registry = "match"
NpmFirst == remoteTag => (registry = "match" /\ localTag = "match")
ReleaseHasTag == github => remoteTag
Conflict == localTag = "other" \/ registry = "other"
CompleteOrReject == <>(IF Conflict THEN phase = "blocked" ELSE phase = "released")
PublishedEventuallyTagged == (~Conflict /\ registry = "match") ~> remoteTag
====
