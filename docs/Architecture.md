---
title: Architecture
tags:
  - cla
  - architecture
---

# Architecture

The action is one Node 24 program. `action.yml` runs `dist/index.js`, which esbuild bundles from
[`src/main.ts`](../src/main.ts). It never checks out code: everything it knows about the pull
request comes from the GitHub REST and GraphQL APIs and from the event payload file.

The design and its reasons are in [PLAN.md](../PLAN.md). This note describes what the code does.
The source files are described one by one in [[Modules]].

## Two tokens

| Client | Input | Used for |
| --- | --- | --- |
| `gh` | `github-token` (the job token by default) | Pull request commits and comments, the sticky comment, the commit status, repository access checks, resolving bot and co-author logins, lock and unlock |
| `cla` | `cla-token` (GitHub App token or PAT) | Reading and writing the signatures file, organization membership checks |

Both clients are built by `githubClient` in [`src/github.ts`](../src/github.ts) with the Octokit
retry plugin: three retries, and no retry for 400, 401, 403, 404, 409, 410, 422 and 451.

## Flow of a run

```mermaid
flowchart TD
  E[Event payload] --> M[main.ts: run]
  M -->|closed and merged| L[lock.ts: lock conversation]
  M -->|reopened| U[lock.ts: unlock conversation]
  M -->|opened, synchronize, reopened| C[check.ts: checkPullRequest]
  M -->|issue_comment: recheck or sign phrase| C
  C --> P[people.ts: fetchPeople]
  C --> S[store.ts: readSignatures]
  C --> N[signing.ts: find signature comments]
  N -->|new signatures| A[store.ts: appendSignatures]
  C --> B[membership.ts: member and access checks]
  C --> W[allowlist.ts: resolve bot ids]
  P --> V[coverage.ts: classifyPeople]
  S --> V
  A --> V
  B --> V
  W --> V
  V --> R[report.ts: comment, status, summary]
  R --> O[Sticky comment, commit status, outputs]
```

1. **Configuration.** `loadConfig` reads and validates the inputs. A bad input throws
   `ConfigError`; the job fails and no status is set.
2. **Event routing.** `run` reads `GITHUB_REPOSITORY`, `GITHUB_EVENT_NAME` and the file at
   `GITHUB_EVENT_PATH`.
   - Pull request event, action `closed`: lock the conversation if the pull request was merged
     and `lock-after-merge` is true. Nothing else happens.
   - Action `reopened`: unlock (when `lock-after-merge` is true), then check.
   - Actions `opened` and `synchronize`: check. Other actions are ignored.
   - `issue_comment`, action `created`, on a pull request: check when the body is `recheck`
     (case-insensitive, trimmed) or contains the sign phrase. Comments by `github-actions[bot]`
     and comments that carry the report marker are ignored. The head commit and the opener are
     read with `pulls.get`.
   - Any other event is logged and ignored.
3. **People.** `fetchPeople` pages through the pull request commits with a GraphQL query, 100 per
   page, up to 100 pages. For each commit it takes the author, the committer (unless it is
   `web-flow`, id 19864447) and the `Co-authored-by` trailers. A trailer with a
   `users.noreply.github.com` address is resolved to an account, one request per login for the whole
   run; any other trailer email, and an
   author email with no linked account, becomes an "unknown email" person. People are
   deduplicated by numeric id and carry the roles `opener`, `author`, `committer`, `coauthor`.
4. **Signatures.** `readSignatures` loads the signatures file. When GitHub answers 404 it asks for the
   branch too: only a readable branch without the file means that nobody has signed. The action then lists the pull
   request comments, oldest first, and takes as a new signature each comment that matches the
   sign phrase, was written by one of the collected people, and is not already recorded for that
   user id and the current `cla-version`. New signatures are appended with `appendSignatures`.
5. **Membership and access.** For each known user the action asks whether they are a member of
   the organization (with the `cla` client) and, if not, whether they have access to the
   repository (with the `gh` client). Results are cached per login for the run.
6. **Classification.** `classifyPeople` gives each person one reason, in this order: unknown
   email, organization member, has repository access, allowlisted bot, signed (a signature at
   least `minimum-version`), outdated (only older signatures), missing.
7. **Opener guard.** `impersonatedOpener` flags an opener who is neither an author nor a
   co-author of any commit, unless the opener is a member or has repository access.
8. **Report.** `publish` creates or updates the sticky comment, sets the commit status on the
   head commit with the comment as its target URL, sets the outputs, and writes the step summary.
   When the comment cannot be read or written, the status is still set and then the job fails.

## Design decisions

- **The decision is a commit status, not the job result.** The status is written on the head
  commit, also from a comment event, so a signature does not need a workflow re-run. A green job
  with a failing status means someone still has to sign. A red job means the action itself broke,
  usually before it could set a status.
- **Handled failures become an `error` status.** A missing `cla-token`, an invalid or unreadable
  signatures file, a signatures repository or branch that is not found, five lost write races, and any
  other GitHub request that the decision needs (commits, comments, co-authors, allowlisted bots,
  membership, access) raise `ClaCheckError`; the job stays green and the status description names the
  request and tells maintainers to read the run log. The private signatures repository is the reason a missing token is never
  treated as a pass.
- **Identity is the numeric user id.** Signatures, allowlisted bots and deduplication use the id,
  because a login can be renamed and an email can be pointed at another account.
- **Unverified is not a pass.** A 401 or 403 from the membership or the collaborator endpoint
  marks the person "unverified"; they are asked to sign and the comment says the lookup failed.
  After the first such answer the remaining lookups of that kind are skipped for the run.
- **The signatures file can grow past 1 MB.** The contents API gives no content for such a file, so
  the action reads the blob with the same sha instead. That works up to the 100 MB that GitHub accepts
  for a file.
- **The signatures file is append-only.** A write sends the blob sha it read. On HTTP 409 (a
  stale sha), or HTTP 422 when the run was creating the file and another run created it first,
  the file is read again and the new entries are appended to what the other writer stored, up to
  five attempts. A file whose `schema` is not `1`, or with an entry that lacks a field or
  has a malformed `cla_version`, is
  refused rather than rewritten.
- **Only its own comment is the sticky comment.** The report starts with the hidden marker
  `<!-- pyrlyn-cla -->`, but the action edits a comment only when its author is the account of
  `github-token`, because anyone can paste the marker and another bot can quote the report. The
  account is the `viewer` of the GraphQL API, which also answers for the job token and app tokens.
  After a change to a token of another account the next run posts a new comment.
- **The report cannot be forged through commit data.** An unknown email is rendered inside a
  `<code>` element with every character outside `a-zA-Z0-9@.+-` written as a numeric entity.
- **A signature is a short comment of its own.** Quoted lines do not count, and a comment much
  longer than the phrase is treated as conversation. `github-actions[bot]` never signs, although
  its comment repeats the phrase.
- **No pull request code runs.** The action is meant for `pull_request_target`, which runs with
  a write token from the base branch, so it only calls the API.
