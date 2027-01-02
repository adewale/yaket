# Dependency update triage — 2027-01-02

This records the 0.7.0 release preparation. The later
[post-release dependency resolution](dependency-resolution-2027-01-02.md)
implements a TypeScript 7 build/check path while retaining the legacy compiler
for ESLint; the blocked single-slot replacement below remains unsupported.

The five open Dependabot updates failed during `npm ci`, before application
verification. Their failures are peer-version conflicts, not extraction
regressions. Do not work around them with `--force` or `--legacy-peer-deps`.

| PR | Conflict | Resolution |
| --- | --- | --- |
| [#13](https://github.com/adewale/yaket/pull/13), Vitest 5.1.2 | Coverage 4.1.12 requires exactly Vitest 4.1.12 | Upgrade the Vitest and coverage pair together |
| [#15](https://github.com/adewale/yaket/pull/15), coverage 5.1.2 | Requires exactly Vitest 5.1.2, not the retained 4.1.12 | Same coordinated upgrade |
| [#14](https://github.com/adewale/yaket/pull/14), Stryker core 10.3.0 | Checker and Vitest runner 9.6.1 require core 9.6.1 | Upgrade core, checker and runner together |
| [#16](https://github.com/adewale/yaket/pull/16), Stryker checker 10.3.0 | Requires exactly core 10.3.0 | Same coordinated upgrade, including the runner absent from these PRs |
| [#17](https://github.com/adewale/yaket/pull/17), TypeScript 7.1.2 | `typescript-eslint@8.79.0` requires TypeScript `>=4.8.4 <6.1.0` | Defer until the lint toolchain supports the compiler in its `typescript` slot |

Registry metadata confirms Cloudflare's Vitest plugin 1.13.2 supports Vitest
`^4.1.0 || ^5.0.0`. Stryker 10 requires Node 22 or newer; Vitest 5 requires
Node `^22.12.0 || ^24.0.0 || >=26.0.0`. The documented development requirement
(Node 22.19+) and Node 22 CI satisfy these constraints. This does not change
the published extraction library's Node 20 support.

## Initial isolated validation

A clean archive of `dca1804` was installed with the Vitest 5.1.2 pair and
Stryker 10.3.0 trio, retaining TypeScript 5.9.3. Under Node 22.24.0/npm 10.9.9:

- Clean install and `npm ci` passed without peer overrides.
- `npm run verify` passed: 437 tests, eight reference-dependent skips, two
  Worker tests, build, package smoke and package validation.
- CLI coverage passed all 38 tests with 100% statements, branches, functions
  and lines.
- Stryker's dry run passed its initial 415-test run. This is integration
  evidence, **not** a full mutation score.
- The built package passed its separate Node 20 smoke check.

## Integrated validation

The five-package upgrade is now applied together in the manifest and lockfile.
A fresh `npm ci` and `npm ls` pass without invalid peers. Under Node 22.24.0,
with the pinned Python 3.12.16 reference required rather than skipped:

- `npm run verify`: 507 tests and two Worker tests passed, followed by build,
  package smoke and publint.
- `npm run test:python-parity`: all 90 tests passed across six files.
- CLI coverage: all 38 tests passed; 100% statements, branches, functions and lines.
- `npm run test:models`: 23 expected model outcomes and five conforming traces.
- The built package again passed Node 20 smoke validation.
- `npm audit`: zero reported vulnerabilities, including development dependencies.
- Full Stryker 10 run: 789 direct kills, eight timeouts, 19 survivors and two
  uncovered mutants out of 818; killed-only 96.45%, Stryker score 97.43%.

See [the mutation report](mutation-testing-2027-01-02.md) for timeout and survivor
accounting. No production extraction source changes were needed for these upgrades.

## Preventing recurrence

`.github/dependabot.yml` groups the Vitest family and Stryker family for all
update types, including majors. Other development tooling remains grouped for
minor/patch updates. TypeScript 7 remains a separate, explicitly blocked
upgrade rather than weakening npm's peer checks or silently suppressing all
future compiler updates.
