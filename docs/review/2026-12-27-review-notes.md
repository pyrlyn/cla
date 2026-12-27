---
title: Review notes (Dec 27)
tags:
  - cla
  - research
---

# Review notes (Dec 27)

Third review pass on `main` at `52d9d4a`: the whole of `src/`, the scenarios and the CI state. The bug found (a lost race when two runs create the signatures file) is fixed in a separate pull request (`fix/review-bugs-20261227`).

## Tests have not run in CI since at least Dec 14, and never on Node 26

The `test` job in `.github/workflows/ci.yml` runs `npm test` only when `SKIP_CI_TESTS` is not `true`. The repository variable is `true`: the push runs on `main` of Dec 14, Dec 18, Dec 23, Dec 24, Dec 26 and Dec 27 all printed "tests skipped by SKIP_CI_TESTS". A green CI run therefore says nothing about the tests.

That also leaves the Node 26 question open. Renovate (#92, Dec 23) moved `mise.toml` and the workflows to Node 26, while the comment on the same line of [`mise.toml`](../../mise.toml) still says that on Node 26 msw adds about 0.5 s per request and the scenarios time out. The scenarios use vitest's default 5 s timeout and make about ten requests each, so the comment's numbers would time most of them out. msw has since moved to 3.0.12 (#98). Neither could be checked here (no Node 26 locally, no installed dependencies, no CI test run).

Suggest: unset `SKIP_CI_TESTS` for this repository (or run `npm test` once on Node 26 by hand). If the scenarios time out, pin the test job to Node 24, which is also the action runtime (`using: node24` in `action.yml`), rather than raising the timeout; if they pass, drop the warning from `mise.toml`.

## The signatures file stops working past 1 MB

[`src/store.ts`](../../src/store.ts) reads the file with the contents API. For a file over 1 MB that API returns `encoding: "none"` and an empty `content`, so `parseFile("")` fails and every run reports "invalid file". At about 350 bytes per entry that is roughly 3,000 signatures. Suggest reading through the Git blobs API (`git/blobs/{sha}`) when `content` is empty, or splitting the file by year.

## Any bot's comment with the marker counts as the sticky comment

`upsertComment` in [`src/check.ts`](../../src/check.ts) edits the first comment whose author has `type === "Bot"` and whose body has the marker. Another GitHub App that quotes the report would be picked; editing its comment fails with 403 and the job fails. Matching the bot id of the token that posts (the `github-actions[bot]` id 41898282, or the app's own id) would be exact.
