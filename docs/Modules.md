---
title: Modules
tags:
  - cla
  - module
---

# Modules

All source is in [`src/`](../src), one concern per file. esbuild bundles it into
`dist/index.js`. The runtime packages are `@actions/core`, `@actions/github` and
`@octokit/plugin-retry`. How the files work together is in [[Architecture]].

## main.ts

[`src/main.ts`](../src/main.ts) is the entry point. `run()` loads the configuration, masks both
tokens in the log, reads the event from `GITHUB_EVENT_PATH` and routes it: `onPullRequest` for
`pull_request_target` and `pull_request`, `onComment` for `issue_comment`. Any thrown error ends
in `core.setFailed`. The module calls `run()` on load unless the `VITEST` environment variable is
`true`.

Depends on: `check`, `config`, `github`, `lock`, `report`, `signing`.

## config.ts

[`src/config.ts`](../src/config.ts) exports the `Config` interface and `loadConfig()`, which reads
every input of `action.yml`, applies defaults and validates: required values, `true`/`false`
booleans, dotted numeric versions, `owner/name` for the signatures repository, a 64-character hex
`document-sha256`. Failures throw `ConfigError`.

Depends on: `allowlist`, `errors`, `signing`, `version`.

## check.ts

[`src/check.ts`](../src/check.ts) is the orchestrator. `checkPullRequest(config, ref)` takes a
`PullRef` (owner, repository, number, head sha, opener, repository id, whether the owner is an
organization), runs `evaluate` and then `publish`. `evaluate` collects people, reads and appends
signatures, runs the membership and access lookups, and builds the `ReportModel`. `publish`
upserts the sticky comment (found by its marker and the account of `github-token`), creates the commit status, sets the outputs and writes the step
summary. A `ClaCheckError` is published as an error report instead of failing the job.

Depends on: `allowlist`, `coverage`, `errors`, `github`, `membership`, `people`, `report`,
`signing`, `store`.

## people.ts

[`src/people.ts`](../src/people.ts) finds everyone whose work is in the pull request.
`fetchPeople` runs the paginated GraphQL commits query and resolves `Co-authored-by` trailers, asking
for each login once;
`collectPeople` merges the opener and the commits into a list of `Person` values, either
`KnownUser` (login, id, roles) or `UnknownEmail` (email, optional name, roles). `WEB_FLOW_ID` is
the committer id that is skipped.

Depends on: `coAuthors`, `errors`, `github`.

## coAuthors.ts

[`src/coAuthors.ts`](../src/coAuthors.ts) exports `parseCoAuthors(message)`. It finds
`Co-authored-by: Name <email>` lines, removes duplicates, and reads the login and the numeric id
from both shapes of the GitHub noreply address (`<id>+<login>@users.noreply.github.com` and the
older `<login>@users.noreply.github.com`). Ported from `iainmcgin/cla-github-action`.

## signing.ts

[`src/signing.ts`](../src/signing.ts) holds the default `SIGN_PHRASE` and the phrase matcher.
`commentContainsSignature(body, phrase)` ignores case, repeated whitespace and a trailing `.` or
`!`, does not count quoted lines (`>`), lines shown as code (fenced, also on a list item line, or
indented) or lines inside HTML comments, and rejects a comment whose extra text is longer than the
phrase (at least 32 characters are always allowed). `isSignatureComment` also refuses comments
by `github-actions[bot]`. Ported from `iainmcgin/cla-github-action`.

## store.ts

[`src/store.ts`](../src/store.ts) reads and writes the signatures file through the contents API.
It exports the `Signature` interface, `readSignatures` (a missing file is an empty list, but only in a
branch that the token can read) and
`appendSignatures` (append-only, retried up to five times on HTTP 409, or on HTTP 422 when another
run created the file first). The file is validated on
every read; storage failures are mapped to `ClaCheckError`. A file over 1 MB is read through the blobs
API. The file format is in
[[Usage#Signatures file]].

Depends on: `config` (type only), `errors`, `github`.

## membership.ts

[`src/membership.ts`](../src/membership.ts) answers two questions and caches the answers per
login.

- `checkMembership` / `membershipCache`: is the login a member of the organization? Results are
  `member`, `not_member` or `unverified`. The function has a `token` mode (members API) and a
  `public` mode (public membership API); `check.ts` uses `token`.
- `checkRepositoryAccess` / `accessCache`: does the repository list the login as a collaborator?
  Results are `access`, `no_access` or `unverified`.

Depends on: `errors`, `github`.

## allowlist.ts

[`src/allowlist.ts`](../src/allowlist.ts) handles the bot allowlist. `parseAllowlist` turns the
comma-separated input into exact and wildcard patterns and rejects entries that do not end in
`[bot]`. `resolveAllowlistIds` finds the numeric id of each exact entry, from `DEFAULT_BOT_IDS`
(`dependabot[bot]`, `github-actions[bot]`, `renovate[bot]`) or the users API. `isAllowlisted`
matches an exact entry by login and id, and a wildcard entry by login pattern.

Depends on: `errors`, `github`.

## coverage.ts

[`src/coverage.ts`](../src/coverage.ts) is the pure decision logic. `classifyPeople` returns a
`Classified` row (person plus `Reason`) for everyone; the reasons are `member`, `collaborator`,
`bot`, `signed`, `missing`, `unknown_email` and `outdated`. `impersonatedOpener` returns the
login of an opener who authored nothing and is not an insider.

Depends on: `version`, and the types of `membership`, `people` and `store`.

## report.ts

[`src/report.ts`](../src/report.ts) turns a `ReportModel` into text: `renderComment` (the sticky
comment, starting with `MARKER`), `renderStatus` (state and a description of at most 140
characters), `renderTable` and `renderSummary`. `isCovered` and `missingLogins` compute the two
outputs.

Depends on: the types of `coverage`.

## version.ts

[`src/version.ts`](../src/version.ts) compares dotted numeric versions: `isVersion`,
`compareVersions` (missing parts count as 0, so `1.0` equals `1.0.0`) and `versionSatisfies`.

## lock.ts

[`src/lock.ts`](../src/lock.ts) exports `lockConversation` (lock reason `resolved`) and
`unlockConversation`. A 403 that says the conversation is already locked, or not locked, is
treated as success.

Depends on: `errors`, `github`.

## github.ts

[`src/github.ts`](../src/github.ts) exports `githubClient(token)`, the Octokit client with the
retry plugin, and the `Github` type. It calls the global `fetch` at request time so tests can
replace it.

## errors.ts

[`src/errors.ts`](../src/errors.ts) defines `ConfigError` (bad input, fails the job) and
`ClaCheckError` (handled failure, reported as an `error` status with a description cut to 140
characters), plus the helpers `lookupFailed` (turns a failed GitHub request into a `ClaCheckError`),
`httpStatus` and `errorText`.

## Tests

| Path | Content |
| --- | --- |
| [`tests/unit/`](../tests/unit) | One vitest file per module for `allowlist`, `coAuthors`, `config`, `coverage`, `errors`, `lock`, `membership`, `people`, `report`, `signing` and `version`. |
| [`tests/integration/scenarios.test.ts`](../tests/integration/scenarios.test.ts) | Whole runs of `run()` against a fake GitHub API. |
| [`tests/helpers/fakeGithub.ts`](../tests/helpers/fakeGithub.ts) | `FakeGithub`, the msw handlers that stand in for the GitHub API and record statuses, comments and file writes. |
| [`tests/helpers/run.ts`](../tests/helpers/run.ts) | Sets the `INPUT_*` and `GITHUB_*` environment variables, writes an event file and imports `src/main.ts` fresh for each run. |
