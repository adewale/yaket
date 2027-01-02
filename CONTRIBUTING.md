# Contributing

Thanks for your interest in improving Yaket.

## Development Setup

Use Node.js 22.19+ for development tooling. The published extraction library
continues to support Node.js 20; CI also smoke-tests the built package on 20.
Build and typecheck scripts explicitly invoke TypeScript 7.1.2 through the
`@typescript/native` npm alias. The ordinary `typescript` dependency stays on
5.x for ESLint and classic Compiler API consumers; it is not the build compiler.
Use `npm run build` / `npm run typecheck`, not an ambiguous bare `tsc` binary.
Both packages expose a `tsc` bin, so `.bin/tsc` ownership is not a contract.

```bash
git clone https://github.com/adewale/yaket.git
cd yaket
npm install
```

Dependabot monitors npm tooling weekly. Vitest and Stryker updates are grouped
by family, including major upgrades: update `vitest` with `@vitest/coverage-v8`,
and update all three `@stryker-mutator/*` packages together. Do not bypass peer
conflicts with `--force` or `--legacy-peer-deps`. The native alias is pinned
within typescript-estree's optional native peer range (`>=7.1.2 <7.2.0`).
Dependabot allows compatible native patches but defers 7.2+ and legacy compiler
major upgrades until their peer/API compatibility is explicitly reviewed.
The experimental native ESLint backend is not enabled.
After dependency changes, run `npm audit` and the checks below. Scoped overrides in `package.json` keep
Stryker's minimatch and semver, Miniflare's ws, and typed-rest-client's qs on
patched versions. Remove each override once its parent package permits the
patched range. Changes to Stryker's dependencies
also need `npm run test:mutation` to check the mutation runner itself.

fast-check 5 uses namespace imports and **always** returns a Promise from
`fc.assert`, even for `fc.property`. Await each assertion in an async test;
otherwise a rejected property becomes an unhandled rejection outside the test.
Type-aware `no-floating-promises` linting covers tests, with `void` suppression
disallowed. It uses the retained classic TypeScript compiler for type information.
Test-tool upgrades also need a mutation check: a passing positive suite alone
cannot prove that failing properties are attributed correctly.

## Before Opening A Pull Request

Run the standard verification steps:

```bash
npm run typecheck
npm test
npm run test:cli:coverage
npm run test:cloudflare
npm run build
npm run smoke:package
npm run check:package
```

For compiler or Node typings changes, also run the independent minimum-runtime
check (requires registry access for its pinned consumer dependencies):

```bash
npm exec --yes --package=node@20 -- npm run smoke:node20
```

It compiles all production source, including the CLI, against isolated Node 20
typings and compiles/runs a packed-package consumer using TypeScript 5.9.3,
`skipLibCheck: false`, and all three public entry points. A negative control
must reject Node 22's `globSync`, proving that the project's Node 26 development
typings do not leak into this guard. CI runs this after its Node 20 package smoke.
Newer development typings do not raise the published runtime minimum.

If you are touching scoring, dedup, or parity-sensitive areas, also run:

```bash
npm run benchmark
npm run benchmark:multilingual   # if Python YAKE is available locally
npm run bundle-size              # writes docs/benchmarks/bundle-size.md
```

The Python-gated tests (`test/python-parity.test.ts`,
`test/differential-fuzz.test.ts`, `test/seqm-parity.test.ts`,
`test/segtok-parity.test.ts`, `test/multilingual-parity.test.ts`, and
`test/improvements.test.ts`) auto-skip
when no upstream YAKE checkout is available. To run them the way CI does:

```bash
# Use Python 3.12 and a virtual environment; do not install the pinned
# reference dependencies into a system-managed Python environment.
python3.12 -m venv /tmp/yaket-python-venv
. /tmp/yaket-python-venv/bin/activate
scripts/setup-python-parity.sh   # pinned upstream YAKE in /tmp/yake + pinned deps
YAKET_REQUIRE_PYTHON_REFERENCE=1 npm run test:python-parity
```

The setup script requires a new checkout path. Reuse an existing pinned
checkout by activating its Python environment and running the test command
without repeating setup.

`YAKET_PYTHONPATH` overrides the checkout location (default `/tmp/yake`).
With `YAKET_REQUIRE_PYTHON_REFERENCE=1` a missing checkout fails instead of
skipping. A new test that needs the reference must import
`test/helpers/python-reference.ts` and be listed in `test:python-parity`;
`test/python-parity-lane.test.ts` enforces both. The benchmark script falls
back to "Python YAKE comparison unavailable" rather than failing when the
subprocess cannot import the module.

For scoring, cache, stream or release state changes, run `npm run test:models`.
This separate command uses Bash and the pinned Everystate CLI. See the
[model scope and trace instructions](verification/README.md). For new
properties, choose generators that exercise the behavior and check the result
against an independent expectation. Retain a minimized regression case for
each confirmed bug.

## Contribution Guidelines

1. Prefer the smallest correct change.
2. Preserve deterministic output ordering unless there is a very clear reason to change it.
3. Add regression tests for any bug fix or parity difference you address.
4. Use red-green-refactor TDD plus property-based tests (`fast-check`) for behavior-changing work — failing test first, minimal change to pass, then refactor.
5. Keep the extraction core free of Node-only dependencies (`fs`, `path`, `child_process`, native bindings). Node-only code lives in `src/cli.ts` and `scripts/`.
6. Keep Bobbin-specific logic out of the extraction core unless it is truly reusable.
7. Update documentation when public behavior changes.

## Pull Request Notes

Useful things to include in a PR description:

1. what changed
2. why it changed
3. whether ranking or dedup behavior changed
4. what tests or benchmarks were run
