import { http, HttpResponse, type HttpHandler } from "msw";

export interface ActorFixture {
  email?: string;
  name?: string;
  login?: string;
  id?: number;
}

export interface CommitFixture {
  message?: string;
  author: ActorFixture | null;
  committer: ActorFixture | null;
}

export interface CommentFixture {
  id: number;
  body: string;
  created_at: string;
  html_url: string;
  user: { login: string; id: number; type?: string } | null;
}

export interface StatusCall {
  sha: string;
  state: string;
  description: string;
  context: string;
  target_url?: string;
}

function gqlActor(actor: ActorFixture | null): Record<string, unknown> | null {
  if (!actor) return null;
  return {
    email: actor.email ?? null,
    name: actor.name ?? null,
    user: actor.id && actor.login ? { login: actor.login, databaseId: actor.id } : null,
  };
}

export class FakeGithub {
  commits: CommitFixture[] = [];
  comments: CommentFixture[] = [];
  members = new Set<string>();
  /** Status code to force for every members lookup. */
  memberHttp: number | null = null;
  /** Logins with access to pyrlyn/cox. */
  collaborators = new Set<string>();
  /** Status code to force for every collaborator lookup. */
  collaboratorHttp: number | null = null;
  collaboratorCalls = 0;
  file: { sha: string; text: string } | null = null;
  emptyRepo = false;
  contentsStatus: number | null = null;
  /** Status code to force for the branch of the signatures repository. */
  branchHttp: number | null = null;
  /** Status code to force for every users lookup. */
  userHttp: number | null = null;
  userCalls: string[] = [];
  /** Answer the commits query with a GraphQL error. */
  graphqlError = false;
  /** Status code to force for listing the pull request comments. */
  commentsHttp: number | null = null;
  /** Status code to force for posting a comment. */
  createHttp: number | null = null;
  pageSize = 100;
  statuses: StatusCall[] = [];
  puts: string[] = [];
  created: string[] = [];
  updated: string[] = [];
  locks = 0;
  unlocks = 0;
  graphqlCalls = 0;
  /** On the first write, store this JSON instead and answer 409. */
  raceFile: string | null = null;
  private raced = false;
  private nextComment = 500;
  headSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  opener = { login: "alice", id: 10 };
  /** The account of github-token. */
  account = { login: "github-actions[bot]", id: 41898282, type: "Bot" };

  handlers = (): HttpHandler[] => {
    return [
      http.post("https://api.github.com/graphql", async ({ request }) => {
        const body = (await request.json()) as { query?: string; variables?: { cursor?: string | null } };
        if (body.query?.includes("viewer")) {
          return HttpResponse.json({ data: { viewer: { login: this.account.login } } });
        }
        this.graphqlCalls += 1;
        if (this.graphqlError) return HttpResponse.json({ data: null, errors: [{ message: "Something went wrong" }] });
        const start = body.variables?.cursor ? Number(body.variables.cursor) : 0;
        const slice = this.commits.slice(start, start + this.pageSize);
        const next = start + slice.length;
        return HttpResponse.json({
          data: {
            repository: {
              pullRequest: {
                commits: {
                  totalCount: this.commits.length,
                  pageInfo: { hasNextPage: next < this.commits.length, endCursor: String(next) },
                  edges: slice.map((commit) => ({
                    node: {
                      commit: {
                        message: commit.message ?? "",
                        author: gqlActor(commit.author),
                        committer: gqlActor(commit.committer),
                      },
                    },
                  })),
                },
              },
            },
          },
        });
      }),
      http.get(/\/repos\/pyrlyn\/cox\/issues\/\d+\/comments$/, () =>
        this.commentsHttp
          ? HttpResponse.json({ message: "nope" }, { status: this.commentsHttp })
          : HttpResponse.json(this.comments),
      ),
      http.post(/\/repos\/pyrlyn\/cox\/issues\/\d+\/comments$/, async ({ request }) => {
        if (this.createHttp) return HttpResponse.json({ message: "nope" }, { status: this.createHttp });
        const body = (await request.json()) as { body: string };
        const issue = Number(new URL(request.url).pathname.split("/")[5]);
        const id = this.nextComment++;
        const comment: CommentFixture = {
          id,
          body: body.body,
          created_at: "2026-10-03T12:00:00Z",
          html_url: `https://github.com/pyrlyn/cox/pull/${issue}#issuecomment-${id}`,
          user: this.account,
        };
        this.comments.push(comment);
        this.created.push(body.body);
        return HttpResponse.json(comment);
      }),
      http.patch(/\/repos\/pyrlyn\/cox\/issues\/comments\/\d+$/, async ({ request }) => {
        const body = (await request.json()) as { body: string };
        const id = Number(new URL(request.url).pathname.split("/").pop());
        const existing = this.comments.find((comment) => comment.id === id);
        if (existing) existing.body = body.body;
        this.updated.push(body.body);
        return HttpResponse.json(existing ?? { id, body: body.body });
      }),
      http.post(/\/repos\/pyrlyn\/cox\/statuses\/[^/]+$/, async ({ request }) => {
        const body = (await request.json()) as Omit<StatusCall, "sha">;
        const sha = decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");
        this.statuses.push({ sha, ...body });
        return HttpResponse.json({ state: body.state });
      }),
      http.get(/\/repos\/pyrlyn\/cla-signatures\/contents\//, () => {
        if (this.emptyRepo) {
          return HttpResponse.json({ message: "Git Repository is empty." }, { status: 409 });
        }
        if (this.contentsStatus) {
          return HttpResponse.json({ message: "nope" }, { status: this.contentsStatus });
        }
        if (!this.file) return HttpResponse.json({ message: "Not Found" }, { status: 404 });
        return HttpResponse.json({
          type: "file",
          // As GitHub answers: no content for a file over 1 MB.
          ...(Buffer.byteLength(this.file.text) > 1024 * 1024
            ? { encoding: "none", content: "" }
            : { encoding: "base64", content: Buffer.from(this.file.text, "utf8").toString("base64") }),
          sha: this.file.sha,
        });
      }),
      http.get(/\/repos\/pyrlyn\/cla-signatures\/branches\/[^/]+$/, () =>
        this.branchHttp
          ? HttpResponse.json({ message: "Not Found" }, { status: this.branchHttp })
          : HttpResponse.json({ name: "main" }),
      ),
      http.put(/\/repos\/pyrlyn\/cla-signatures\/contents\//, async ({ request }) => {
        const body = (await request.json()) as { content: string; sha?: string };
        const text = Buffer.from(body.content, "base64").toString("utf8");
        if (this.raceFile && !this.raced) {
          this.raced = true;
          const create = body.sha === undefined;
          this.file = { sha: "race-sha", text: this.raceFile };
          // As GitHub answers: a create that another writer beat is 422 ("sha" wasn't
          // supplied), an update with a stale sha is 409.
          return create
            ? HttpResponse.json({ message: 'Invalid request.\n\n"sha" wasn\'t supplied.' }, { status: 422 })
            : HttpResponse.json({ message: "sha conflict" }, { status: 409 });
        }
        this.file = { sha: this.raced ? "after-race" : "written-sha", text };
        this.puts.push(text);
        return HttpResponse.json({ content: { sha: this.file.sha } });
      }),
      http.get(/\/orgs\/pyrlyn\/members\/[^/]+$/, ({ request }) => {
        const login = decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");
        if (this.memberHttp) return HttpResponse.json({ message: "forbidden" }, { status: this.memberHttp });
        if (this.members.has(login)) return new HttpResponse(null, { status: 204 });
        return HttpResponse.json({ message: "Not Found" }, { status: 404 });
      }),
      http.get(/\/repos\/pyrlyn\/cox\/collaborators\/[^/]+$/, ({ request }) => {
        const login = decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");
        this.collaboratorCalls += 1;
        if (this.collaboratorHttp) {
          return HttpResponse.json({ message: "forbidden" }, { status: this.collaboratorHttp });
        }
        if (this.collaborators.has(login)) return new HttpResponse(null, { status: 204 });
        return HttpResponse.json({ message: "Not Found" }, { status: 404 });
      }),
      http.get(/\/orgs\/pyrlyn\/public_members\/[^/]+$/, ({ request }) => {
        const login = decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");
        if (this.members.has(login)) return new HttpResponse(null, { status: 204 });
        return HttpResponse.json({ message: "Not Found" }, { status: 404 });
      }),
      http.get(/\/repos\/pyrlyn\/cla-signatures\/git\/blobs\/[^/]+$/, ({ request }) => {
        const sha = new URL(request.url).pathname.split("/").pop();
        if (!this.file || sha !== this.file.sha) {
          return HttpResponse.json({ message: "Not Found" }, { status: 404 });
        }
        // GitHub breaks the base64 text into lines.
        const content = Buffer.from(this.file.text, "utf8").toString("base64").replace(/.{60}/g, "$&\n");
        return HttpResponse.json({ sha, encoding: "base64", content });
      }),
      http.get(/\/repos\/pyrlyn\/cox\/pulls\/\d+$/, () =>
        HttpResponse.json({
          number: 12,
          merged: false,
          head: { sha: this.headSha },
          user: this.opener,
        }),
      ),
      http.put(/\/repos\/pyrlyn\/cox\/issues\/\d+\/lock$/, () => {
        this.locks += 1;
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(/\/repos\/pyrlyn\/cox\/issues\/\d+\/lock$/, () => {
        this.unlocks += 1;
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(/\/users\/[^/]+$/, ({ request }) => {
        const login = decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");
        this.userCalls.push(login);
        if (this.userHttp) return HttpResponse.json({ message: "rate limit" }, { status: this.userHttp });
        if (login === "legacy") return HttpResponse.json({ login: "legacy", id: 77 });
        return HttpResponse.json({ message: "Not Found" }, { status: 404 });
      }),
    ];
  }
}
