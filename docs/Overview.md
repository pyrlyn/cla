---
title: Overview
tags:
  - cla
  - overview
---

# Overview

`pyrlyn/cla` is a GitHub Action written in TypeScript. On a pull request it works out who
contributed, decides for each person whether they are covered by the pyrlyn Contributor License
Agreement (CLA), posts one comment that says what is missing, and sets a commit status. A
contributor signs by posting a fixed phrase as a pull request comment; the action records the
signature in a JSON file in a separate repository.

It replaces CLA Assistant Lite (`contributor-assistant/github-action`, archived) in the reusable
`cla` workflow of [`pyrlyn/ci`](https://github.com/pyrlyn/ci).

## Who it is for

- Maintainers of repositories that require a signed CLA before merging outside contributions.
- Contributors, who see the comment and sign by commenting.

## What it does today

- Runs on `pull_request_target` (and `pull_request`) for `opened`, `synchronize` and `reopened`,
  and on `issue_comment` for `recheck` or a comment that contains the sign phrase.
- Checks the opener, every commit author, every commit committer except GitHub's `web-flow`, and
  every `Co-authored-by` trailer.
- Covers a person without a signature when they are a member of the owning organization, have
  access to the repository, or are an allowlisted bot matched by login and numeric id.
- Stores signatures append-only in `signatures/cla.json` of `pyrlyn/cla-signatures` (both
  configurable), keyed by numeric user id and CLA version. One signature covers every repository
  that reads the same file.
- Supports CLA versions: `minimum-version` is the oldest signed version that still covers.
- Reports through the commit status `pyrlyn/cla`, one sticky comment, the step summary and two
  outputs.
- Locks the conversation after merge and unlocks it on reopen.

See [[Usage]] for the inputs and [[Architecture]] for how a run proceeds.

## What is not done yet

The action itself is implemented. According to [roadmap.md](../roadmap.md) and section 5 of
[PLAN.md](../PLAN.md), these steps are still open:

- prepare the organization credentials for the action;
- switch the reusable workflow in `pyrlyn/ci` to this action;
- enable the check;
- make the `pyrlyn/cla` status required.

[todo.md](../todo.md) lists open code tasks and [ideas.md](../ideas.md) lists ideas that are not
approved.

## Related pyrlyn repositories

| Repository | Relation |
| --- | --- |
| [`pyrlyn/ci`](https://github.com/pyrlyn/ci) | Holds the agreement text (`CLA.md`, `CLA.ru.md`) and the reusable `cla` workflow that is to call this action. |
| `pyrlyn/cla-signatures` | Default repository of the signatures file. |

## License

Apache-2.0. The phrase matching and the `Co-authored-by` parsing are ported from
`iainmcgin/cla-github-action` and attributed in [NOTICE](../NOTICE).
