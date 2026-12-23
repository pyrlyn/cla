import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { githubClient } from "../../src/github.js";
import { accessCache, checkMembership, checkRepositoryAccess, membershipCache } from "../../src/membership.js";

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function member(status: number): void {
  server.use(
    http.get("https://api.github.com/orgs/pyrlyn/members/alice", () =>
      status === 204 ? new HttpResponse(null, { status: 204 }) : HttpResponse.json({ message: "no" }, { status }),
    ),
    http.get("https://api.github.com/orgs/pyrlyn/public_members/alice", () =>
      status === 204 ? new HttpResponse(null, { status: 204 }) : HttpResponse.json({ message: "no" }, { status }),
    ),
  );
}

describe("checkMembership", () => {
  const octokit = githubClient("ghs_test");

  it("reads private membership with a token", async () => {
    member(204);
    expect(await checkMembership(octokit, "pyrlyn", "alice", "token")).toBe("member");
    member(404);
    expect(await checkMembership(octokit, "pyrlyn", "alice", "token")).toBe("not_member");
    member(403);
    expect(await checkMembership(octokit, "pyrlyn", "alice", "token")).toBe("unverified");
  });

  it("treats a hidden public membership as unverified", async () => {
    member(404);
    expect(await checkMembership(octokit, "pyrlyn", "alice", "public")).toBe("unverified");
    member(204);
    expect(await checkMembership(octokit, "pyrlyn", "alice", "public")).toBe("member");
  });

  it("does not call the API again after a token 403", async () => {
    let calls = 0;
    server.use(
      http.get(/\/orgs\/pyrlyn\/members\//, () => {
        calls += 1;
        return HttpResponse.json({ message: "forbidden" }, { status: 403 });
      }),
    );
    const cached = membershipCache(octokit, "pyrlyn", "token");
    expect(await cached("alice")).toBe("unverified");
    expect(await cached("bob")).toBe("unverified");
    expect(calls).toBe(1);
  });
});

describe("checkRepositoryAccess", () => {
  const octokit = githubClient("ghs_test");

  function collaborator(status: number): void {
    server.use(
      http.get("https://api.github.com/repos/pyrlyn/cox/collaborators/alice", () =>
        status === 204 ? new HttpResponse(null, { status: 204 }) : HttpResponse.json({ message: "no" }, { status }),
      ),
    );
  }

  it("maps 204, 404 and 403", async () => {
    collaborator(204);
    expect(await checkRepositoryAccess(octokit, "pyrlyn", "cox", "alice")).toBe("access");
    collaborator(404);
    expect(await checkRepositoryAccess(octokit, "pyrlyn", "cox", "alice")).toBe("no_access");
    collaborator(403);
    expect(await checkRepositoryAccess(octokit, "pyrlyn", "cox", "alice")).toBe("unverified");
  });

  it("throws on other failures instead of passing", async () => {
    collaborator(422);
    await expect(checkRepositoryAccess(octokit, "pyrlyn", "cox", "alice")).rejects.toThrow(/repository access check/);
  });

  it("does not call the API again after a 403", async () => {
    let calls = 0;
    server.use(
      http.get(/\/repos\/pyrlyn\/cox\/collaborators\//, () => {
        calls += 1;
        return HttpResponse.json({ message: "forbidden" }, { status: 403 });
      }),
    );
    const cached = accessCache(octokit, "pyrlyn", "cox");
    expect(await cached("alice")).toBe("unverified");
    expect(await cached("bob")).toBe("unverified");
    expect(calls).toBe(1);
  });
});
