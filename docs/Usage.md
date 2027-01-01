---
title: Usage
tags:
  - cla
  - guide
---

# Usage

The [README](../README.md#usage) has the complete caller workflow: events, permissions,
concurrency, the job condition and the GitHub App token step. This note is the reference for
what the action accepts and produces. How a run proceeds is in [[Architecture#Flow of a run]].

> [!warning]
> Run the action on `pull_request_target` and `issue_comment`. Do not check out the pull request
> and do not put event text into a `run:` script: `pull_request_target` runs with a write token.

## Minimal step

```yaml
- uses: pyrlyn/cla@<sha> # v1.0.0
  with:
    cla-token: ${{ steps.app.outputs.token }}
    document-url: https://github.com/pyrlyn/ci/blob/<sha>/CLA.md
    document-url-ru: https://github.com/pyrlyn/ci/blob/<sha>/CLA.ru.md
    cla-version: "1.0"
    document-sha256: "<sha256 of CLA.md>"
    minimum-version: "1.0"
```

The job needs `contents: read`, `pull-requests: write` and `statuses: write`.

## Inputs

Defined in [`action.yml`](../action.yml) and validated in [`src/config.ts`](../src/config.ts).

| Input | Required | Default | Meaning |
| --- | --- | --- | --- |
| `github-token` | yes | `${{ github.token }}` | Token for the pull request comment, the commit status, the conversation lock and the repository access check |
| `cla-token` | no | empty | GitHub App token or PAT for the signatures file and organization membership. Without it the status is `error` |
| `org` | no | empty | Organization whose members pass. Empty means the organization that owns the repository |
| `members-pass` | no | `true` | Count current members of the organization as covered |
| `collaborators-pass` | no | `true` | Count people with access to the repository as covered |
| `allowlist` | no | `dependabot[bot],github-actions[bot],renovate[bot]` | Comma-separated bot logins. Every entry must end in `[bot]`; `*` is a wildcard |
| `signatures-repository` | no | `pyrlyn/cla-signatures` | `owner/name` of the repository that stores signatures |
| `signatures-branch` | no | `main` | Branch of the signatures file |
| `signatures-path` | no | `signatures/cla.json` | Path of the signatures file |
| `document-url` | yes | | URL of the CLA text linked from the comment |
| `document-url-ru` | no | empty | URL of the Russian CLA text |
| `cla-version` | yes | | CLA version stored with a new signature |
| `document-sha256` | yes | | SHA-256 hex digest (64 characters) of the CLA file, stored with a new signature |
| `minimum-version` | no | value of `cla-version` | Oldest signature version that still covers a person |
| `sign-phrase` | no | `I have read the CLA Document and I hereby sign the CLA` | Comment a contributor posts to sign |
| `status-context` | no | `pyrlyn/cla` | Commit status context |
| `lock-after-merge` | no | `true` | Lock the conversation after merge, unlock it on reopen |
| `require-opener-as-author` | no | `true` | Fail when the opener is not an author or co-author, unless they are a member or have repository access |

Versions are dotted numbers such as `1.0` or `2.1.3`. Missing parts count as 0, so `1.0` and
`1.0.0` are equal. Boolean inputs accept only `true` or `false`. An invalid input fails the job
and no status is set.

## Outputs

| Output | Value |
| --- | --- |
| `covered` | `true` when every checked person is covered and the opener guard passes, otherwise `false` |
| `missing` | JSON array of logins that still need a signature |

The run also writes the status description and the table of people to the step summary.

## Commit status

The decision is the commit status on the pull request head commit, under `status-context`. Its
target URL is the sticky comment.

| State | When |
| --- | --- |
| `success` | Everyone is covered. The description counts members, collaborators, bots and signers |
| `failure` | A commit email is not linked to a GitHub account; or the opener is not an author of any commit; or a signature is missing or older than `minimum-version` |
| `error` | The action could not decide. It could not read or write signatures: no `cla-token`, a signatures repository or branch that is not found or not visible to the token, an empty repository, an invalid file, or repeated write conflicts. Or another GitHub request failed: commits, comments, co-authors, allowlisted bots, membership or access |

## Who is covered

Checked people: the opener, every commit author, every commit committer except `web-flow`, and
every `Co-authored-by` trailer. Each person gets the first result that applies:

1. **Unknown email.** The commit email is not linked to a GitHub account. This stays failing
   until the email is linked or the commits are rewritten.
2. **Organization member** (`members-pass`). Read with `cla-token`. In a repository owned by a
   user account there is no organization to check unless `org` is set.
3. **Has access to the repository** (`collaborators-pass`). Read with `github-token` from
   `GET /repos/{owner}/{repo}/collaborators/{user}`. The owner of a user-owned repository counts
   without a lookup.
4. **Allowlisted bot.** An exact entry matches by login and numeric id; the ids of the three
   default bots are built in and other ids are looked up. A wildcard entry matches by login.
5. **Signed.** The signatures file has an entry for the user id with a version of at least
   `minimum-version`.
6. **Outdated** or **missing.** The person is asked to sign.

If a membership or access lookup answers 401 or 403, the person is not passed on that ground and
the comment says the lookup could not be verified.

## Signing and rechecking

A contributor signs by posting the phrase as a new comment on the pull request, alone:

```text
I have read the CLA Document and I hereby sign the CLA
```

Case, extra whitespace and a trailing `.` or `!` do not matter. A quoted phrase does not count,
nor does one shown as code or hidden in an HTML comment, and neither does a comment with much more
text than the phrase. Only comments by people who are
part of the pull request are recorded.

A comment with the body `recheck` runs the check again without signing.

## Signatures file

The file is JSON with `"schema": 1` and a `signatures` array. A missing file is treated as an
empty list and is created by the first signature. Entries are only appended; each commit to the
signatures repository has the message `cla: record signature for <login>` or
`cla: record <n> signatures`.

| Field | Value |
| --- | --- |
| `user` | Login at the time of signing |
| `user_id` | Numeric GitHub user id; with `cla_version` it identifies the signature |
| `cla_version` | Value of `cla-version`; a file with an entry that is not a dotted number is refused |
| `document_sha256` | Value of `document-sha256` |
| `signed_at` | Creation time of the signing comment |
| `comment_id`, `comment_url` | The signing comment |
| `repository`, `repository_id` | Repository of the pull request |
| `pull_request` | Pull request number |
