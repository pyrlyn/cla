import { httpStatus, lookupFailed } from "./errors.js";
import type { Github } from "./github.js";

export type MemberState = "member" | "not_member" | "unverified";

/**
 * `token` uses the org members API (app token or PAT). `public` is the fallback
 * when no such token exists: a hidden member is unverified, not a confirmed non-member.
 * A 403 is the token lacking Members: read — same outcome, and not a pass.
 */
export async function checkMembership(
  octokit: Github,
  org: string,
  login: string,
  mode: "token" | "public",
): Promise<MemberState> {
  try {
    if (mode === "public") {
      await octokit.rest.orgs.checkPublicMembershipForUser({ org, username: login });
      return "member";
    }
    await octokit.rest.orgs.checkMembershipForUser({ org, username: login });
    return "member";
  } catch (error) {
    const status = httpStatus(error);
    if (status === 204) return "member";
    if (mode === "public" && status === 404) return "unverified";
    if (mode === "token" && status === 404) return "not_member";
    if (status === 403 || status === 401) return "unverified";
    throw lookupFailed("read organization membership", error, `membership check for ${login} failed`);
  }
}

export function membershipCache(
  octokit: Github,
  org: string,
  mode: "token" | "public",
): (login: string) => Promise<MemberState> {
  const cache = new Map<string, MemberState>();
  let blocked = false;
  return async (login) => {
    const hit = cache.get(login);
    if (hit) return hit;
    // A 403 is about the token, not the person. Further calls fail the same way.
    if (blocked) return "unverified";
    const state = await checkMembership(octokit, org, login, mode);
    if (state === "unverified" && mode === "token") blocked = true;
    cache.set(login, state);
    return state;
  };
}

export type AccessState = "access" | "no_access" | "unverified";

/**
 * Anyone the repository lists as a collaborator has access to it: outside
 * collaborators, team members, members through the base permission, and owners.
 * `GITHUB_TOKEN` can read this (Metadata: read). A 401 or 403 is about the token
 * and is unverified, not a pass.
 */
export async function checkRepositoryAccess(
  octokit: Github,
  owner: string,
  repo: string,
  login: string,
): Promise<AccessState> {
  try {
    await octokit.rest.repos.checkCollaborator({ owner, repo, username: login });
    return "access";
  } catch (error) {
    const status = httpStatus(error);
    if (status === 404) return "no_access";
    if (status === 403 || status === 401) return "unverified";
    throw lookupFailed("read repository access", error, `repository access check for ${login} failed`);
  }
}

export function accessCache(
  octokit: Github,
  owner: string,
  repo: string,
): (login: string) => Promise<AccessState> {
  const cache = new Map<string, AccessState>();
  let blocked = false;
  return async (login) => {
    const hit = cache.get(login);
    if (hit) return hit;
    if (blocked) return "unverified";
    const state = await checkRepositoryAccess(octokit, owner, repo, login);
    if (state === "unverified") blocked = true;
    cache.set(login, state);
    return state;
  };
}
