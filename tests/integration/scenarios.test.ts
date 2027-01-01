import { readFileSync } from "node:fs";

import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { FakeGithub } from "../helpers/fakeGithub.js";
import { PHRASE, SHA256, aliceCommit, opened, outputs, runEvent, setInputs } from "../helpers/run.js";

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  process.exitCode = undefined;
});
afterAll(() => server.close());

function use(fake: FakeGithub): void {
  server.use(...fake.handlers());
}

function summary(): string {
  return readFileSync(process.env.GITHUB_STEP_SUMMARY ?? "", "utf8");
}

function saved(fake: FakeGithub): { schema: number; signatures: Array<Record<string, unknown>> } {
  const text = fake.puts.at(-1);
  if (!text) throw new Error("nothing was written");
  return JSON.parse(text) as { schema: number; signatures: Array<Record<string, unknown>> };
}

describe("pull request check", () => {
  it("fails an unsigned outsider and posts the phrase", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    use(fake);
    setInputs();
    const output = await runEvent("pull_request_target", opened());
    expect(process.exitCode).toBeUndefined();
    expect(fake.statuses).toEqual([
      expect.objectContaining({
        state: "failure",
        context: "pyrlyn/cla",
        description: "CLA 1.0 signature missing: @alice. See the pull request comment.",
        sha: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      }),
    ]);
    expect(fake.statuses[0]?.target_url).toContain("#issuecomment-");
    expect(fake.created[0]).toContain(PHRASE);
    expect(fake.created[0]).toContain("@alice");
    expect(fake.created[0]).toContain("<!-- pyrlyn-cla -->");
    expect(fake.puts).toEqual([]);
    expect(outputs(output)).toContain("false");
    expect(outputs(output)).toContain('["alice"]');
    expect(summary()).toContain("Missing signature");
  });

  it("records a signature and turns the status green", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.comments = [
      {
        id: 9,
        body: PHRASE,
        created_at: "2026-10-02T08:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-9",
        user: { login: "alice", id: 10 },
      },
    ];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({
        state: "success",
        description: "All 1 contributor covered (1 signed CLA 1.0)",
      }),
    );
    const file = saved(fake);
    expect(file.schema).toBe(1);
    expect(file.signatures).toEqual([
      expect.objectContaining({
        user: "alice",
        user_id: 10,
        cla_version: "1.0",
        document_sha256: SHA256,
        comment_id: 9,
        repository: "pyrlyn/cox",
        repository_id: 4242,
        pull_request: 12,
      }),
    ]);
    expect(fake.created[0]).not.toContain("@");
  });

  it("does not take over a user's comment that carries the marker", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.comments = [
      {
        id: 7,
        body: "<!-- pyrlyn-cla -->\nAll contributors are covered.",
        created_at: "2026-10-02T00:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/1#issuecomment-7",
        user: { login: "mallory", id: 66, type: "User" },
      },
    ];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.updated).toEqual([]);
    expect(fake.created).toHaveLength(1);
    expect(fake.comments[0]?.body).toBe("<!-- pyrlyn-cla -->\nAll contributors are covered.");
    expect(fake.statuses[0]?.target_url).not.toContain("#issuecomment-7");
  });

  it("does not take over another bot's comment that quotes the report", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    const quote = "Report of the CLA check:\n<!-- pyrlyn-cla -->\nAll contributors are covered.";
    fake.comments = [
      {
        id: 7,
        body: quote,
        created_at: "2026-10-02T00:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-7",
        user: { login: "digest[bot]", id: 66, type: "Bot" },
      },
    ];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.updated).toEqual([]);
    expect(fake.created).toHaveLength(1);
    expect(fake.comments[0]?.body).toBe(quote);
    expect(fake.statuses[0]?.target_url).not.toContain("#issuecomment-7");
  });

  it.each([
    ["the job token", { login: "github-actions[bot]", id: 41898282, type: "Bot" }],
    ["a personal token", { login: "maintainer", id: 30, type: "User" }],
  ])("edits its comment on the next run with %s", async (_, account) => {
    const fake = new FakeGithub();
    fake.account = account;
    fake.commits = [aliceCommit()];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    fake.members.add("alice");
    await runEvent("pull_request_target", { ...opened(), action: "synchronize" });
    expect(fake.created).toHaveLength(1);
    expect(fake.updated).toHaveLength(1);
    expect(fake.comments).toHaveLength(1);
    expect(fake.comments[0]?.body).toContain("All contributors are covered");
    expect(fake.statuses.map((status) => status.state)).toEqual(["failure", "success"]);
    expect(fake.statuses[1]?.target_url).toBe(fake.statuses[0]?.target_url);
  });

  it("does not treat a quoted phrase as a signature", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.comments = [
      {
        id: 9,
        body: `> ${PHRASE}`,
        created_at: "2026-10-02T08:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-9",
        user: { login: "alice", id: 10 },
      },
    ];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.puts).toEqual([]);
    expect(fake.statuses[0]?.state).toBe("failure");
  });

  it("does not record a phrase that is only shown inside a code block", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.comments = [
      {
        id: 9,
        body: `Is this the text?\n\n\`\`\`\n${PHRASE}\n\`\`\``,
        created_at: "2026-10-02T08:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-9",
        user: { login: "alice", id: 10 },
      },
    ];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.puts).toEqual([]);
    expect(fake.statuses[0]?.state).toBe("failure");
  });

  it("rechecks an existing signature onto the pull request head", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.file = {
      sha: "s1",
      text: JSON.stringify({
        schema: 1,
        signatures: [
          {
            user: "old-login",
            user_id: 10,
            cla_version: "1.0",
            document_sha256: SHA256,
            signed_at: "2026-10-01T00:00:00Z",
            comment_id: 3,
            comment_url: "https://github.com/pyrlyn/cox/pull/1#issuecomment-3",
            repository: "pyrlyn/ketch",
            repository_id: 1,
            pull_request: 1,
          },
        ],
      }),
    };
    use(fake);
    setInputs();
    await runEvent("issue_comment", {
      action: "created",
      issue: { number: 12, pull_request: { url: "https://api.github.com/repos/pyrlyn/cox/pulls/12" } },
      comment: {
        id: 4,
        body: "recheck",
        user: { login: "alice", id: 10 },
        created_at: "2026-10-03T00:00:00Z",
      },
      repository: { id: 4242 },
    });
    expect(fake.puts).toEqual([]);
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({ state: "success", sha: fake.headSha, context: "pyrlyn/cla" }),
    );
  });

  it("keeps both signatures when two runs create the file at once", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.comments = [
      {
        id: 9,
        body: `\n  ${PHRASE}  \n`,
        created_at: "2026-10-02T08:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-9",
        user: { login: "alice", id: 10 },
      },
    ];
    const bob = {
      user: "bob",
      user_id: 2,
      cla_version: "1.0",
      document_sha256: SHA256,
      signed_at: "2026-10-02T07:00:00Z",
      comment_id: 8,
      comment_url: "https://github.com/pyrlyn/ketch/pull/4#issuecomment-8",
      repository: "pyrlyn/ketch",
      repository_id: 8,
      pull_request: 4,
      note: "keep",
    };
    fake.raceFile = JSON.stringify({ schema: 1, signatures: [bob] });
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    const file = saved(fake);
    expect(file.signatures.map((entry) => entry.user)).toEqual(["bob", "alice"]);
    expect(file.signatures[0]).toEqual(bob);
    expect(process.exitCode).toBeUndefined();
  });

  it("keeps the other writer's signature when an update races", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.comments = [
      {
        id: 9,
        body: PHRASE,
        created_at: "2026-10-02T08:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-9",
        user: { login: "alice", id: 10 },
      },
    ];
    const signature = (user: string, id: number) => ({
      user,
      user_id: id,
      cla_version: "1.0",
      document_sha256: SHA256,
      signed_at: "2026-10-01T07:00:00Z",
      comment_id: id,
      comment_url: `https://github.com/pyrlyn/ketch/pull/4#issuecomment-${id}`,
      repository: "pyrlyn/ketch",
      repository_id: 8,
      pull_request: 4,
    });
    const carol = signature("carol", 3);
    const bob = signature("bob", 2);
    fake.file = { sha: "old-sha", text: JSON.stringify({ schema: 1, signatures: [carol] }) };
    fake.raceFile = JSON.stringify({ schema: 1, signatures: [carol, bob] });
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    const file = saved(fake);
    expect(file.signatures.map((entry) => entry.user)).toEqual(["carol", "bob", "alice"]);
    expect(fake.statuses[0]).toEqual(expect.objectContaining({ state: "success" }));
    expect(process.exitCode).toBeUndefined();
  });

  it("reads and extends a signatures file over 1 MB", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit(), { author: { login: "bob", id: 20 }, committer: null }];
    fake.comments = [
      {
        id: 9,
        body: PHRASE,
        created_at: "2026-10-02T08:00:00Z",
        html_url: "https://github.com/pyrlyn/cox/pull/12#issuecomment-9",
        user: { login: "alice", id: 10 },
      },
    ];
    const signatures = Array.from({ length: 4000 }, (_, index) => ({
      user: index === 3999 ? "bob" : `user-${index}`,
      user_id: index === 3999 ? 20 : 100_000 + index,
      cla_version: "1.0",
      document_sha256: SHA256,
      signed_at: "2026-10-01T07:00:00Z",
      comment_id: index + 1,
      comment_url: `https://github.com/pyrlyn/ketch/pull/4#issuecomment-${index + 1}`,
      repository: "pyrlyn/ketch",
      repository_id: 8,
      pull_request: 4,
    }));
    fake.file = { sha: "big-sha", text: JSON.stringify({ schema: 1, signatures }, null, 2) };
    expect(fake.file.text.length).toBeGreaterThan(1024 * 1024);
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({
        state: "success",
        description: "All 2 contributors covered (2 signed CLA 1.0)",
      }),
    );
    expect(saved(fake).signatures).toEqual([...signatures, expect.objectContaining({ user: "alice" })]);
  });

  it.each(["", "1.x", "v1.0", "1.0 "])("refuses a signatures file with the version %j", async (version) => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    const entry = {
      user: "alice",
      user_id: 10,
      cla_version: "1.0",
      document_sha256: SHA256,
      signed_at: "2026-10-01T00:00:00Z",
      comment_id: 3,
      comment_url: "https://github.com/pyrlyn/cox/pull/1#issuecomment-3",
      repository: "pyrlyn/cox",
      repository_id: 4242,
      pull_request: 1,
    };
    const text = JSON.stringify({ schema: 1, signatures: [entry, { ...entry, cla_version: version }] });
    fake.file = { sha: "s1", text };
    use(fake);
    setInputs();
    const log = vi.spyOn(process.stdout, "write").mockReturnValue(true);
    await runEvent("pull_request_target", opened());
    const lines = log.mock.calls.map(([line]) => String(line)).join("");
    log.mockRestore();
    expect(lines).toContain(
      "::error::signature entry 2 has a malformed cla_version; expected a dotted number such as 1.0",
    );
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({
        state: "error",
        description: "CLA check could not read signatures (invalid file). Maintainers: see the run log.",
      }),
    );
    expect(fake.puts).toEqual([]);
    expect(fake.file?.text).toBe(text);
  });

  it("passes an organization member without a signature", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.members.add("alice");
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.puts).toEqual([]);
    expect(fake.statuses[0]?.description).toBe("All 1 contributor covered (1 member)");
    expect(fake.created[0]).not.toContain("@");
  });

  it("passes an allowlisted bot by id and login", async () => {
    const fake = new FakeGithub();
    fake.opener = { login: "dependabot[bot]", id: 49699333 };
    fake.commits = [
      {
        message: "chore: bump",
        author: { login: "dependabot[bot]", id: 49699333 },
        committer: { login: "dependabot[bot]", id: 49699333 },
      },
    ];
    use(fake);
    setInputs();
    await runEvent(
      "pull_request_target",
      opened({ user: { login: "dependabot[bot]", id: 49699333 } }),
    );
    expect(fake.statuses[0]?.description).toBe("All 1 contributor covered (1 bot)");
  });

  it("fails when the opener is not an author", async () => {
    const fake = new FakeGithub();
    fake.commits = [
      {
        message: "chore: bump",
        author: { login: "dependabot[bot]", id: 49699333 },
        committer: { login: "web-flow", id: 19864447 },
      },
    ];
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened({ user: { login: "mallory", id: 9 } }));
    expect(fake.statuses[0]?.description).toBe("PR opener @mallory is not an author of any commit.");
    expect(fake.created[0]).toContain("does not cover the opener");
  });

  it("fails on an email that is not linked to GitHub", async () => {
    const fake = new FakeGithub();
    fake.commits = [
      aliceCommit(),
      {
        message: "fix: unsigned machine",
        author: { email: "dev@example.com", name: "Dev" },
        committer: { login: "alice", id: 10 },
      },
    ];
    fake.pageSize = 1;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.graphqlCalls).toBe(2);
    expect(fake.statuses[0]?.description).toBe(
      "Unknown commit email (not linked to GitHub): 1. See the comment.",
    );
    expect(fake.created[0]).toContain("<code>dev@example.com</code>");
    expect(fake.created[0]).toContain("https://github.com/settings/emails");
  });

  it("rejects a signature of an older version", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.file = {
      sha: "s1",
      text: JSON.stringify({
        schema: 1,
        signatures: [
          {
            user: "alice",
            user_id: 10,
            cla_version: "1.0",
            document_sha256: "cd".repeat(32),
            signed_at: "2026-01-01T00:00:00Z",
            comment_id: 3,
            comment_url: "https://github.com/pyrlyn/cox/pull/1#issuecomment-3",
            repository: "pyrlyn/cox",
            repository_id: 4242,
            pull_request: 1,
          },
        ],
      }),
    };
    use(fake);
    setInputs({ "cla-version": "2.0", "minimum-version": "2.0" });
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.state).toBe("failure");
    expect(fake.created[0]).toContain("You signed version 1.0; version 2.0 is now required");
    expect(fake.puts).toEqual([]);
  });

  it("sets an error status when the signatures token is missing", async () => {
    const fake = new FakeGithub();
    use(fake);
    setInputs({ "cla-token": "" });
    const output = await runEvent("pull_request_target", opened());
    expect(process.exitCode).toBeUndefined();
    expect(fake.graphqlCalls).toBe(0);
    expect(fake.statuses[0]?.state).toBe("error");
    expect(fake.statuses[0]?.description).toBe(
      "CLA check could not read signatures (missing cla-token). Maintainers: see the run log.",
    );
    expect(outputs(output)).toContain("false");
  });

  it("sets an error status when signature storage answers 403", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.contentsStatus = 403;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.description).toBe(
      "CLA check could not read signatures (HTTP 403). Maintainers: see the run log.",
    );
    expect(process.exitCode).toBeUndefined();
  });

  it("sets an error status when the token cannot see the signatures repository", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.branchHttp = 404;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    const text =
      "CLA check could not read signatures (repository or branch not found). Maintainers: see the run log.";
    expect(fake.statuses).toEqual([expect.objectContaining({ state: "error", description: text })]);
    expect(fake.created[0]).toContain(text);
    expect(fake.created[0]).not.toContain("@alice");
    expect(fake.puts).toEqual([]);
    expect(process.exitCode).toBeUndefined();
  });

  it("sets an error status when a co-author lookup fails", async () => {
    const fake = new FakeGithub();
    fake.commits = [
      { ...aliceCommit(), message: "feat: pair\n\nCo-authored-by: Bob <bob@users.noreply.github.com>" },
    ];
    fake.userHttp = 403;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses).toEqual([
      expect.objectContaining({
        state: "error",
        description: "CLA check could not look up a co-author (HTTP 403). Maintainers: see the run log.",
      }),
    ]);
    expect(process.exitCode).toBeUndefined();
  });

  it("looks up each co-author once, whatever the number of commits", async () => {
    const fake = new FakeGithub();
    const trailers = ["Legacy <legacy@", "Legacy <Legacy@", "Gone <gone@", "Gone <gone@"];
    fake.commits = trailers.map((trailer) => ({
      ...aliceCommit(),
      message: `feat: pair\n\nCo-authored-by: ${trailer}users.noreply.github.com>`,
    }));
    fake.pageSize = 1;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.userCalls).toEqual(["legacy", "gone"]);
    expect(fake.statuses[0]?.description).toBe(
      "Unknown commit email (not linked to GitHub): 1. See the comment.",
    );
  });

  it("sets an error status when an allowlisted bot cannot be looked up", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.userHttp = 403;
    use(fake);
    setInputs({ allowlist: "my-app[bot]" });
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({
        state: "error",
        description:
          "CLA check could not look up an allowlisted bot (HTTP 403). Maintainers: see the run log.",
      }),
    );
  });

  it("sets an error status when the commits cannot be read", async () => {
    const fake = new FakeGithub();
    fake.graphqlError = true;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({
        state: "error",
        description: "CLA check could not read the pull request commits. Maintainers: see the run log.",
      }),
    );
    expect(process.exitCode).toBeUndefined();
  });

  it.each([
    ["listed", "commentsHttp", "error"],
    ["posted", "createHttp", "failure"],
  ] as const)("sets the status and fails the job when comments cannot be %s", async (_, field, state) => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake[field] = 403;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses).toHaveLength(1);
    expect(fake.statuses[0]?.state).toBe(state);
    expect(fake.statuses[0]?.target_url).toBeUndefined();
    expect(process.exitCode).toBe(1);
  });

  it("sets an error status when the signatures repository is empty", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.emptyRepo = true;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.description).toBe(
      "CLA check could not read signatures (empty repository). Maintainers: see the run log.",
    );
    expect(fake.puts).toEqual([]);
  });

  it("says membership could not be verified on 403 and still requires a signature", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.memberHttp = 403;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.state).toBe("failure");
    expect(fake.created[0]).toContain("Organization membership or repository access could not be verified");
  });

  it("passes a collaborator of the repository without a signature", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.collaborators.add("alice");
    use(fake);
    setInputs();
    const output = await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({ state: "success", description: "All 1 contributor covered (1 collaborator)" }),
    );
    expect(fake.puts).toEqual([]);
    expect(outputs(output)).toContain("true");
  });

  it("checks membership in the organization that owns the repository", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.members.add("alice");
    use(fake);
    setInputs({ org: "" });
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.description).toBe("All 1 contributor covered (1 member)");
    expect(fake.collaboratorCalls).toBe(0);
  });

  it("still asks an outsider to sign when a collaborator co-authors", async () => {
    const fake = new FakeGithub();
    fake.commits = [
      aliceCommit(),
      {
        message: "feat: outside work",
        author: { login: "mallory", id: 9, email: "m@example.com" },
        committer: { login: "mallory", id: 9, email: "m@example.com" },
      },
    ];
    fake.collaborators.add("alice");
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.description).toBe("CLA 1.0 signature missing: @mallory. See the pull request comment.");
  });

  it("lets a collaborator open a pull request of bot commits", async () => {
    const fake = new FakeGithub();
    fake.commits = [
      {
        message: "chore: bump",
        author: { login: "dependabot[bot]", id: 49699333 },
        committer: { login: "web-flow", id: 19864447 },
      },
    ];
    fake.collaborators.add("maintainer");
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened({ user: { login: "maintainer", id: 8 } }));
    expect(fake.statuses[0]?.state).toBe("success");
  });

  it("asks a collaborator to sign when collaborators-pass is false", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.collaborators.add("alice");
    use(fake);
    setInputs({ "collaborators-pass": "false" });
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.state).toBe("failure");
    expect(fake.collaboratorCalls).toBe(0);
  });

  it("says access could not be verified on a collaborator 403", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.collaboratorHttp = 403;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", opened());
    expect(fake.statuses[0]?.state).toBe("failure");
    expect(fake.created[0]).toContain("repository access could not be verified");
  });

  it("passes the owner of a user-owned repository without an organization lookup", async () => {
    const fake = new FakeGithub();
    fake.commits = [
      {
        message: "feat: owner work",
        author: { login: "pyrlyn", id: 5, email: "o@example.com" },
        committer: { login: "pyrlyn", id: 5, email: "o@example.com" },
      },
    ];
    // An organization lookup would fail the run; a user owner has no organization.
    fake.memberHttp = 500;
    use(fake);
    setInputs();
    await runEvent("pull_request_target", {
      ...opened({ user: { login: "pyrlyn", id: 5 } }),
      repository: { id: 4242, owner: { type: "User" } },
    });
    expect(fake.statuses[0]?.description).toBe("All 1 contributor covered (1 collaborator)");
    expect(fake.collaboratorCalls).toBe(0);
  });

  it("locks only a merged pull request", async () => {
    const merged = new FakeGithub();
    use(merged);
    setInputs();
    await runEvent("pull_request_target", { action: "closed", pull_request: { number: 12, merged: true }, repository: { id: 4242 } });
    expect(merged.locks).toBe(1);
    expect(merged.statuses).toEqual([]);

    const closed = new FakeGithub();
    server.resetHandlers();
    use(closed);
    await runEvent("pull_request_target", { action: "closed", pull_request: { number: 12, merged: false }, repository: { id: 4242 } });
    expect(closed.locks).toBe(0);
  });

  it("unlocks a reopened pull request and checks again", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.members.add("alice");
    use(fake);
    setInputs();
    await runEvent("pull_request_target", { ...opened(), action: "reopened" });
    expect(fake.unlocks).toBe(1);
    expect(fake.statuses[0]?.state).toBe("success");
  });

  it("runs the check when a comment is the sign phrase", async () => {
    const fake = new FakeGithub();
    fake.commits = [aliceCommit()];
    fake.file = {
      sha: "s1",
      text: JSON.stringify({
        schema: 1,
        signatures: [
          {
            user: "old-login",
            user_id: 10,
            cla_version: "1.0",
            document_sha256: SHA256,
            signed_at: "2026-10-01T00:00:00Z",
            comment_id: 3,
            comment_url: "https://github.com/pyrlyn/cox/pull/1#issuecomment-3",
            repository: "pyrlyn/ketch",
            repository_id: 1,
            pull_request: 1,
          },
        ],
      }),
    };
    use(fake);
    setInputs();
    await runEvent("issue_comment", {
      action: "created",
      issue: { number: 12, pull_request: { url: "https://api.github.com/repos/pyrlyn/cox/pulls/12" } },
      comment: {
        id: 4,
        body: PHRASE,
        user: { login: "alice", id: 10 },
        created_at: "2026-10-03T00:00:00Z",
      },
      repository: { id: 4242 },
    });
    expect(fake.statuses[0]).toEqual(
      expect.objectContaining({ state: "success", sha: fake.headSha, context: "pyrlyn/cla" }),
    );
  });

  it("ignores a comment that is neither a signature nor a recheck", async () => {
    const fake = new FakeGithub();
    use(fake);
    setInputs();
    await runEvent("issue_comment", {
      action: "created",
      issue: { number: 12, pull_request: { url: "https://api.github.com/repos/pyrlyn/cox/pulls/12" } },
      comment: {
        id: 4,
        body: "thanks, looks good",
        user: { login: "alice", id: 10 },
        created_at: "2026-10-03T00:00:00Z",
      },
      repository: { id: 4242 },
    });
    expect(fake.statuses).toEqual([]);

    const bot = new FakeGithub();
    server.resetHandlers();
    use(bot);
    await runEvent("issue_comment", {
      action: "created",
      issue: { number: 12, pull_request: { url: "https://api.github.com/repos/pyrlyn/cox/pulls/12" } },
      comment: {
        id: 5,
        body: PHRASE,
        user: { login: "github-actions[bot]", id: 41898282 },
        created_at: "2026-10-03T00:00:00Z",
      },
      repository: { id: 4242 },
    });
    expect(bot.statuses).toEqual([]);
  });

  it("fails the job on bad configuration and sets no status", async () => {
    const fake = new FakeGithub();
    use(fake);
    setInputs({ "document-sha256": "nope" });
    await runEvent("pull_request_target", opened());
    expect(process.exitCode).toBe(1);
    expect(fake.statuses).toEqual([]);
  });
});
