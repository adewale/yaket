# Dependency PR resolution — 2027-01-02

This is post-release maintenance. The published 0.7.0 archive, its tag at
`66fc785`, and the release's historical verification records are unchanged.
The updates below supersede the version-only proposals in PRs
[#17](https://github.com/adewale/yaket/pull/17),
[#21](https://github.com/adewale/yaket/pull/21), and
[#22](https://github.com/adewale/yaket/pull/22).

## TypeScript 7 without breaking classic Compiler API consumers

Replacing the ordinary `typescript` package with 7.1.2 remains invalid:
`typescript-eslint@8.79.0` requires `>=4.8.4 <6.1.0`, and TypeScript 7's root
export is not the classic Compiler API. Ignoring npm peers would not fix that.

Instead, keep `typescript@5.9.3` for ESLint and other classic API consumers, and
install `@typescript/native: npm:typescript@7.1.2` for compilation. The published
`@typescript-eslint/typescript-estree@8.79.0` metadata explicitly declares this
native alias as an optional peer in the range `>=7.1.2 <7.2.0`. This setup uses
that compatible dependency shape, not the experimental native ESLint backend.
No parser configuration, lint rules, strictness flags, or declaration checks
were disabled.

Both compiler packages expose a `tsc` binary. `build` and both `typecheck`
invocations therefore address `node_modules/@typescript/native/bin/tsc`
explicitly. Bare `tsc` bin ownership is not relied upon. This is a genuine
TypeScript 7 build/check migration, **not** removal of the legacy compiler.

Dependabot retains compatible patch updates. Legacy compiler major upgrades
and native versions 7.2+ are deferred explicitly; revisit these policies when
the lint/tooling API and native peer ranges permit replacement. Editors or
third-party tools that resolve `typescript` directly still receive 5.x.

## fast-check 5 migration

With 5.0.1 installed, the pre-migration typecheck failed with TS1192 because
fast-check no longer has a default export. Targeted tests also failed during
collection with an undefined `fc`. All 18 imports now use `import * as fc`.

The initial import-only migration passed the positive suite but was not enough.
A full mutation check exposed 16 excluded `RuntimeError` mutants: rejected
properties escaped as unhandled rejections, and Stryker then crashed while
stringifying Vitest's serialized error. Its passing 97.38% threshold score was
**not accepted** as evidence of a sound integration.

An isolated `ComposedWord` lower/upper-case mutation reproduced the problem:
Vitest reported passing tests plus an unhandled rejection instead of a failed
test. fast-check 5's `fc.assert` always returns a Promise, including when used
with `fc.property`. All 32 assertion calls are now awaited; 30 formerly
synchronous calls and their enclosing test callbacks needed this correction.
Existing properties, assertions, generator settings, seeds, run counts and skip
conditions are unchanged.

Type-aware `@typescript-eslint/no-floating-promises` now guards every test,
using the retained classic compiler and the existing tooling tsconfig. `void`
suppression is disallowed. A negative control feeds the pre-await test to the
real ESLint API and verifies that the discarded assertion Promise is rejected.
No compiler, lint or test settings were weakened to make this migration pass.

Passing the suite is not a claim that fast-check 4 and 5 generate identical
sequences. fast-check 5's Node 22.12+ requirement is covered by the existing
Node 22.19+ development requirement; it is not a shipped runtime dependency.

## Node 26 development types with a Node 20 runtime minimum

The development typings upgrade is 24.19.5 to 26.6.12, with Undici types
7.24.6 to 8.9.0. Static review found no current production API or exported
declaration requiring Node 26. The extraction entrypoints do not import the
Node-only CLI; its current filesystem, URL and process calls predate Node 20.

Newer ambient types nevertheless can admit APIs unavailable on the minimum
runtime. `target: ES2022` alone does not prevent this. The new
`npm run smoke:node20` check runs on Node 20 in CI after the existing package
smoke and independently:

1. Packs the built package and installs that local archive, TypeScript 5.9.3,
   and `@types/node@20.19.43` in a temporary consumer, with install scripts off.
2. Requires a Node 22-only `globSync` import to fail with TS2305. This negative
   control proves that the project's Node 26 ambient types cannot leak in.
3. Compiles every production source file, including the CLI, against those
   isolated Node 20 types with `skipLibCheck: false` and existing strictness.
4. Compiles a consumer of root/browser/worker exports with the same compiler
   and type settings, then executes it and checks concrete extraction output
   and cross-entrypoint equivalence.
5. Rejects execution on the wrong Node major and removes its temporary tree
   in `finally`; subprocesses have a two-minute bound.

This keeps the source/API compatibility check on the supported platform,
independent of the newer development typings and native build compiler.
Registry access for the pinned consumer dependencies is intentional in this
package integration check, not hidden in unit tests.

## Integrated validation

Node 22.24.0 development checks, pinned Python 3.12.16 and YAKE
`f7944f645106d8c37c6999a1ba66d222f215a151`, plus Node 20.20.2 runtime checks:

| Command/check | Result |
| --- | --- |
| Clean `npm ci`; dependency resolution | Passed without force flags or peer-range overrides |
| Native compiler version | 7.1.2; ordinary compiler remains 5.9.3 |
| `npm run verify` | 507 tests, two Worker tests, native build, package smoke and publint passed |
| `npm run test:python-parity` | 90 tests passed; reference required, no skips |
| `npm run test:cli:coverage` | 38 tests; 100% statements, branches, functions and lines |
| `npm run test:models` | 23 expected model outcomes and five conforming traces |
| Node 20 `smoke:package` | Passed |
| Node 20 `smoke:node20` | Production/platform and packed-consumer checks passed, including the newer-API negative control |
| Wrong-runtime negative control | Node 22 invocation rejected with the intended assertion |
| Promise-handling negative control | Real ESLint rejects the pre-await property; focused faulty-source run now fails its test rather than leaking a rejection |
| Corrected full mutation check | 818 valid mutants; 789 direct kills, eight timeouts, 19 survivors, two uncovered; zero errors or exclusions |
| `npm audit` | Zero reported vulnerabilities, including development dependencies |
| Independent read-only review | No issues found in compiler routing, import migration or minimum-runtime guard |

Reproduce the additional minimum-runtime check after building:

```sh
npm run build
npm exec --yes --package=node@20 -- npm run smoke:node20
```

## Corrected mutation result

The final full `npm run test:mutation` ran on Node 22.24.0, exited zero, and took
2m16s in Stryker (139 seconds including command startup). This is a new full run
after correcting Promise handling, not reuse of the rejected import-only result.

| Classification | Count |
| --- | ---: |
| Direct kills | 789 |
| Stryker timeouts | 8 |
| Survived | 19 |
| No coverage | 2 |
| Runtime / compile errors | 0 / 0 |
| Ignored / pending | 0 / 0 |
| Total / valid denominator | 818 / 818 |

Direct-kill score is **96.45%** (`789 / 818`), separate from Stryker's
**97.43%** including timeouts (`797 / 818`). No `Killed` status had Vitest's
`Test timed out in ` reason, so none of the 789 direct kills is a hidden test
timeout. Three Stryker timeouts explicitly report hit limits; five have no
reason recorded. They remain timeouts, not asserted behavior failures.

All four mutated source files and all 818 mutants remain in scope. Mutation
and Vitest configuration hashes are unchanged; no threshold, timeout or
exclusion was adjusted. This removes all 16 earlier attribution errors and
matches the release audit's aggregate classifications. It does not eliminate
the 19 survivors or two uncovered mutants; retain the limitations recorded in
the [mutation audit](mutation-testing-2027-01-02.md).

Both full reports and the isolated faulty-source red/green reports were kept
as evidence, with the rejected first report clearly labeled `import-only`.
Independent final review accepted the complete await migration, lint guard,
compiler routing and Node 20 integration checks; the corrected full result
satisfies its remaining zero-error gate.

## Cleanup and remaining maintenance

Twelve completed/superseded remote branches were deleted with expected-head
leases, and stale tracking refs were pruned. The closed audit branch was
confirmed folded into PR #3 before removal. The original Bobbin checkout was
not touched. Roughly 810 MiB of disposable Bobbin/dependency checkouts were
removed; lightweight logs and the optional downstream patch were retained in
`/tmp/yaket-session-evidence-2027-01-02`. The pinned Python oracle environment
was retained for later parity checks.

Remaining maintenance is conditional, not a release blocker: retire the classic
compiler when its consumers support replacement, expand consumer corpora when
real inputs arrive, and choose Bobbin's downstream behavior/dependency policy.
These changes do not republish or move the existing 0.7.0 release.
