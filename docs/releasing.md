# Releasing Yaket

This document describes the release process for Yaket and the rules that keep GitHub and npm aligned.

Yaket uses a manual npm-first release model. GitHub Actions validates release tags, but it does not hold npm credentials, publish npm packages, or create official GitHub releases.

## Release Invariants

For a release `X.Y.Z`, all of the following should match:

1. `package.json` version: `X.Y.Z`
2. `package-lock.json` root version: `X.Y.Z`
3. git tag: `vX.Y.Z`
4. npm package version: `X.Y.Z`
5. GitHub release tag: `vX.Y.Z`

The npm package and GitHub release should come from the exact tagged commit.

## Recommended Flow

First prepare and merge/commit the release changes (`package.json`, `package-lock.json`, `CHANGELOG.md`, and any code/docs changes). Then use the single manual release command from a clean `main` that matches `origin/main`:

```bash
npm run release:manual -- X.Y.Z
```

The release runs in ordered stages. Each remote write can succeed even
if the process stops before receiving the reply.

1. Verify a clean index and tracked files. Fetch tags and main. For a new
   release the current branch must be main and equal to origin/main.
2. Capture the commit and check it out into a temporary detached worktree.
   Check the manifest, both lockfile versions and the dated changelog entry.
3. In that worktree run `npm ci`, `npm run verify` and `npm pack --json --ignore-scripts`.
   Verification has already built the package. The packed tarball is the
   artifact for publication. Edits in the original working tree cannot enter it.
4. Create an annotated local tag at the captured commit. Verify its target.
5. Inspect the version's npm integrity. Only a registry E404 permits an
   upload. If the version already exists, require the same tarball integrity.
   Any other registry error or conflicting artifact stops the release.
   Prerelease versions such as `1.0.0-beta.1` use the `next` npm tag and are
   marked as prereleases on GitHub.
6. After npm accepts the package or confirms a match, push the verified tag
   object. The commit is already on main. Create the release with
   `gh release create --generate-notes --verify-tag` if gh is available.
   Otherwise finish the GitHub step manually after checking npm.

The tag-push workflow runs independently. Its results are a separate
post-publication check. Check the Actions run before announcing a release.

## Recovering an interrupted release

Inspect the tag, the version in the registry and the last completed stage.
If no tag was created, repeat the normal command. If a tag exists, check out
its original commit in a clean checkout, then run

```bash
npm run release:manual -- X.Y.Z --resume
```

The tag must resolve to HEAD, and HEAD must be an ancestor of origin/main.
Resume rebuilds the verified archive with the lockfile. Use the same Node
and npm versions so the archive can be reproduced. A matching npm artifact
skips upload. Re-pushing the same tag is safe. An existing GitHub release
for that tag completes recovery. A mismatched tag or artifact needs manual
investigation. Keep the published version and tags intact.

The recovery tests and [Everystate models](../verification/README.md) use
simulated external services. To run them locally, use `npm test` and
`npm run test:models`. The manual release command performs real publication.

## Before tagging

Prepare the version with `npm version X.Y.Z --no-git-tag-version`, update
the changelog, and commit the release changes. Run `npm run verify`,
`npm run benchmark` and, with the reference available,
`npm run benchmark:multilingual`. For changes to the public API, document
the migration and update the README and API reference. Merge the release
commit to main before running the normal release command.

## Automated GitHub Release Validation

The repository includes `.github/workflows/release.yml`.

On every tag push matching `v*.*.*`, it will:

1. verify that the tag version matches `package.json`
2. run `npm ci`
3. run `npm run verify`
4. run `npm run benchmark`
5. check live Python parity against the pinned reference

It intentionally does not publish npm and does not create GitHub releases. This keeps npm credentials out of GitHub and makes npm publish the explicit point of no return.

## npm Authentication

Do not add `NPM_TOKEN` to GitHub for this release model.

Authenticate locally instead:

```bash
npm login
npm whoami
```

Alternatively, keep an npm automation token in your local password manager and configure it only in your local npm environment for the publish command.

## Verification After Release

After publishing and creating the GitHub release:

1. confirm npm reports version `X.Y.Z`
2. confirm the GitHub release exists for `vX.Y.Z`
3. confirm install works:

```bash
npm view @ade_oshineye/yaket version
npm install @ade_oshineye/yaket
```

## Failure Modes To Watch For

1. tag/version mismatch
2. stale `package-lock.json`
3. CI-only floating-point fixture differences
4. pushing a tag before npm publish succeeds
5. creating a GitHub release before npm publish succeeds
6. creating a GitHub release from a commit that differs from the npm publish commit

The safest rule is simple:

> Publish npm first from the exact local release commit, then push the tag and create the GitHub release.
