# Done

The action already checks a pull request, stores signatures, posts one comment, and sets the `pyrlyn/cla` commit status. `npm test` runs the vitest unit and integration suites. `npm run build` writes `dist/index.js`, which is the file GitHub runs.

### T9. Test check errors and lock idempotency

`ClaCheckError` truncation, `httpStatus`, and `errorText` had no direct tests. `lock.ts` treats a 403 as success only when the message says the conversation is already locked or not locked, and that branch was untested. An `issue_comment` whose body is the sign phrase (not `recheck`) was also untested. Done means: unit tests for those branches, plus scenarios for the phrase and for a comment that must not run the check.

`npx vitest run` passed 88 tests in 12 files, including `tests/unit/errors.test.ts`, `tests/unit/lock.test.ts`, and the sign-phrase cases in `tests/integration/scenarios.test.ts`. `github.ts` stays untested on its own: the client factory is already used by the membership tests.

### T2. Sticky comment is only found when authored by a Bot account

`upsertComment` in `src/check.ts` took the first comment with the marker whose author was any bot. With a personal token in `github-token` no comment matched and every run posted a new one, and a comment of another bot that quotes the report could be picked. The author is now compared with the account of the token, read with the GraphQL `viewer` query: `users.getAuthenticated()` from the plan does not answer for the job token or a GitHub App token.

Validation: the scenarios for a personal token and for a quoting bot fail without the change in `src/check.ts`; `npm test` (118 tests), typecheck, lint, and a rebuilt `dist/index.js`.

### T4. Markdown injection into the report via commit author email

Execution plan: add adversarial report tests for Markdown table separators, backticks, HTML and line breaks; encode unknown email text inside a code element in src/report.ts; run all tests, typecheck, lint and regenerate the action bundle. No existing shared escaping helper was found; use built-in string replacement without a new dependency.

`src/report.ts:116-119` renders `row.person.email` — attacker-controlled fork-PR commit data — inside a single-backtick span; a `|` or a backtick breaks out and injects arbitrary Markdown lines into the bot comment (no XSS — GitHub sanitizes — but the report can be forged). Done means: `|` and backticks are escaped when rendering unknown emails.

Validation: the adversarial email test failed before the fix; all 89 tests, typecheck, lint and bundle build pass after it. Unknown email text is encoded inside a code element, preserving a single table cell without allowing Markdown or HTML injection. Regenerated dist/index.js. No new dependency.

### T6. Validate `cla_version` on read, and read a file over 1 MB

The first half of T6 and a finding of the Dec 27 review. `parseFile` in `src/store.ts` now refuses an entry whose `cla_version` is not a dotted number; the run log gives the position of the entry, not its content, because the file is private. For a file over 1 MB the contents API answers `encoding: "none"` with an empty `content`, so the action reads the blob with the same sha.

Validation: 5 new scenarios fail without the change in `src/store.ts`; `npm test` (120 tests), typecheck, lint, and a rebuilt `dist/index.js`. The answers of both endpoints were compared with GitHub for a file of 1.1 MB.

### T9. Restore workflow lint compliance

Execution plan: reproduce jactionlint failures, add per-ref concurrency and bounded jobs, disable checkout credential persistence, and configure Dependabot cooldowns. Re-run the exact shared CI lint command and application tests. Reuse existing workflow patterns and tools; no dependency versions change.

Validation: the shared pipeline jactionlint command failed before the fixes and passes afterwards. All 89 application tests pass. Per-tag release concurrency does not cancel separate releases. The shared pyrlyn/ci references remain floating as required by its no-pinned-ci policy.

### T10. Pass members and collaborators of the target repository

On the creator's word: in any repository, members of the organization that owns it, people with access to it (collaborators, team members, admins, the owner of a user-owned repository) merge without a signature; everyone else signs. `org` now defaults to the repository owner, and the new `collaborators-pass` input (default `true`) reads `GET /repos/{owner}/{repo}/collaborators/{user}` with `github-token`. Access also satisfies the opener guard. A 401/403 on either lookup is unverified, never a pass.

Validation: `npm test` (100 tests, including unit tests for the access check and scenarios for a collaborator, the owning organization, an outside co-author next to a collaborator, a collaborator opening bot commits, `collaborators-pass: false`, a 403, and a user-owned repository), typecheck, lint, and a rebuilt `dist/index.js`.

### T1. A 404 on the signatures file is misreported as "signature missing"

GitHub answers 404 for a missing file and also for a repository that the token cannot see, or a wrong repository or branch name, so an unsigned contributor saw "signature missing" when the storage was unreadable. After a 404 on the file `src/store.ts` now asks for the branch. A readable branch without the file still means that nobody has signed; anything else is an `error` status, "repository or branch not found".

### T3. Transient API failures crash the job with no status; co-author lookups are uncached N+1

Every GitHub request that the decision needs goes through `lookupFailed` in `src/errors.ts` when it fails, so the pull request gets an `error` status that names the request. The pull request comment shows the same text. When only the comment cannot be read or written, the status is set first and then the job fails. Co-author logins are looked up once per run, and a login that does not exist is remembered too.

Validation of T1 and T3: 7 new scenarios fail without the change in `src/`; `npm test` (124 tests), typecheck, lint, and a rebuilt `dist/index.js`.
