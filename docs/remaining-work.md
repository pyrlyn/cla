---
title: Remaining work
tags:
  - cla
  - overview
---

# Remaining work

As of 2026-12-31 the action itself is written and released (latest release `1.2.0`), and CI on
`main` is green, but that CI skips the tests. No pyrlyn repository runs the check yet. What remains
is to make the tests count again, publish the fixes merged since `1.2.0`, and carry out the rollout
from section 5 of [PLAN.md](../PLAN.md). The audit cards T1 to T8 in section 7 of the same file stay
the record of detail; [[2026-12-27-review-notes|the review notes]] add three more findings.

## P1: blocks the rollout

- [ ] **Run the tests in CI again.** Done when `SKIP_CI_TESTS` is off for this repository, `npm test`
  passes on `main`, and the Node version of the test job is settled. Source:
  [ci.yml](../.github/workflows/ci.yml), [[2026-12-27-review-notes]].
- [ ] **Release the merged fixes and make releases consistent.** Three fixes landed after `1.2.0`
  ([#78](https://github.com/pyrlyn/cla/pull/78), [#96](https://github.com/pyrlyn/cla/pull/96),
  [#100](https://github.com/pyrlyn/cla/pull/100)). The release workflow only runs for tags like
  `v1.2.0`, the last two tags have no `v`, and `v1` still points at `v1.0.0`. Done when a new release
  comes from the workflow and the README, `package.json` and `v1` agree with it. Source:
  [release.yml](../.github/workflows/release.yml), [[Build#Release]].
- [ ] **Roll the check out.** Done when a reusable workflow calls this action, the agreement text
  has a fixed address, one pilot repository has passed the test list, and the status is required
  there. The workflow and the text the plan refers to are not on `main` of
  [`pyrlyn/ci`](https://github.com/pyrlyn/ci) today, so both have to be added first. Depends on the
  organization credentials. Source: [roadmap.md](../roadmap.md), [PLAN.md](../PLAN.md) 5.3 to 5.6.

## P2: correct results when something fails

- [ ] **Report an error when storage or GitHub cannot be read.** Done when an unreadable signatures
  repository or a failed API call sets the `error` status instead of "signature missing" or no
  status, and co-author lookups are cached. Source: T1 and T3 in [PLAN.md](../PLAN.md).
- [ ] **Find the action's own comment exactly.** Done when the comment is matched by the account of
  the token, so a personal token does not post duplicates and another bot's comment is not picked.
  Source: T2 in [PLAN.md](../PLAN.md), [[2026-12-27-review-notes]].
- [ ] **Read a signatures file of any size and check its versions.** Done when a file over 1 MB is
  read, and an entry with a malformed version is rejected. Source: [[2026-12-27-review-notes]], T6 in
  [PLAN.md](../PLAN.md).

## P3: polish

- [ ] **Close the test gaps that are left.** Rejected signature files, five write conflicts in a
  row, and paging limits have no test. Source: T7 in [PLAN.md](../PLAN.md).
- [ ] **Remove dead code.** Source: T5 in [PLAN.md](../PLAN.md).
- [ ] **Move the design out of `PLAN.md`.** The other task files exist already. Source: T8 in
  [PLAN.md](../PLAN.md).

## In progress

- [#110](https://github.com/pyrlyn/cla/pull/110): adds the company logo to the README.
- [#94](https://github.com/pyrlyn/cla/pull/94) and [#95](https://github.com/pyrlyn/cla/pull/95):
  backups of older work, not meant to be merged. Each needs a check for anything still missing on
  `main`, then a decision to close it.
