---
title: Build and test
tags:
  - cla
  - guide
---

# Build and test

## Toolchain

| Tool | Version | Source |
| --- | --- | --- |
| Node.js | 24 | `mise.toml`; `package.json` requires `>=24`; `action.yml` runs on `node24` |
| npm | bundled with Node.js | Lockfile `package-lock.json` |
| arbitre | 3.2.0 | `mise.toml` (`github:jdx/arbitre`) |
| hk | 2.15.0 | `mise.toml` |
| shellcheck | 0.11.0 | `mise.toml`; arbitre uses it for `run:` scripts |

`mise.toml` notes why Node is pinned to 24: on Node 26 msw adds about half a second per request
and the integration scenarios time out. The npm packages and their purposes are listed in
[toolchain.md](../toolchain.md).

## Commands

```sh
npm ci
npm test
npm run lint
npm run typecheck
npm run build
```

| Script | Runs | Purpose |
| --- | --- | --- |
| `npm test` | `vitest run` | Unit and integration tests in `tests/**/*.test.ts` |
| `npm run lint` | `eslint .` | typescript-eslint recommended rules; `dist/`, `node_modules/` and `coverage/` are ignored |
| `npm run typecheck` | `tsc --noEmit` | Strict type check of `src`, `tests` and `vitest.config.ts` |
| `npm run build` | `esbuild src/main.ts --bundle --platform=node --target=node24 --outfile=dist/index.js --legal-comments=none` | Writes the bundle GitHub runs |

> [!warning]
> `dist/index.js` is committed and is the file GitHub runs. After a change in `src/`, run
> `npm run build` and commit the result. CI fails when the bundle is stale.

## Workflow lint

arbitre checks the workflows, `action.yml` and `dependabot.yml`.
[`.github/arbitre.yaml`](../.github/arbitre.yaml) applies the default profile and the
baseline `.github/arbitre-baseline.json`. [`hk.pkl`](../hk.pkl) runs it as a pre-push hook.

```bash
mise x -- arbitre                  # lint workflows, composite actions, dependabot.yml
mise x -- arbitre --baseline-write # refresh the baseline after fixing findings
mise x -- hk install --mise            # install the pre-push hook once per clone
```

## Continuous integration

[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) runs on pushes to `main` and once for a
pull request: when it is opened, reopened or marked ready for review. Drafts and later pushes start
nothing. Comment `/ci` or `run ci` on the pull request to run it for the last commit
([`ci-command.yml`](../.github/workflows/ci-command.yml)); this needs write access.

Each job runs `npm ci --ignore-scripts` on Node 26. A failed job stops the rest. The order is:

1. `lint`: `npm run lint` and `npm run typecheck`; `dist`: `npm run build` and
   `git diff --exit-code -- dist`, which fails when the committed bundle differs from the build
2. `test`: `npm test` (skipped when the `SKIP_CI_TESTS` variable is `true`)

## Release

[`.github/workflows/release.yml`](../.github/workflows/release.yml) runs when a tag like
`v1.2.1` is pushed. It requires the tagged commit to be an ancestor of `origin/main` and the tag to
be `v` and the version in `package.json`, and then creates a GitHub release with generated notes. A
tag like `1.2.1` starts the workflow as well, only to fail there with a message. The workflow publishes
every release as a prerelease titled `<tag> (dev build)`. The release steps for maintainers are
in the [README](../README.md#release).

## Dependency updates

Dependabot ([`.github/dependabot.yml`](../.github/dependabot.yml)) and Renovate
([`renovate.json`](../renovate.json)) are both configured.
