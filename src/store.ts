import type { Config } from "./config.js";
import { ClaCheckError, errorText, httpStatus, lookupFailed } from "./errors.js";
import type { Github } from "./github.js";
import { isVersion } from "./version.js";

export interface Signature {
  user: string;
  user_id: number;
  cla_version: string;
  document_sha256: string;
  signed_at: string;
  comment_id: number;
  comment_url: string;
  repository: string;
  repository_id: number;
  pull_request: number;
}

interface SignatureFile {
  schema: 1;
  signatures: Signature[];
}

const ATTEMPTS = 5;

function invalid(detail: string): ClaCheckError {
  return new ClaCheckError(
    "CLA check could not read signatures (invalid file). Maintainers: see the run log.",
    detail,
  );
}

function isSignature(value: unknown): value is Signature {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.user === "string" &&
    typeof entry.user_id === "number" &&
    typeof entry.cla_version === "string" &&
    typeof entry.document_sha256 === "string" &&
    typeof entry.signed_at === "string" &&
    typeof entry.comment_id === "number" &&
    typeof entry.comment_url === "string" &&
    typeof entry.repository === "string" &&
    typeof entry.repository_id === "number" &&
    typeof entry.pull_request === "number"
  );
}

function parseFile(text: string): SignatureFile {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw invalid(`signatures file is not JSON: ${errorText(error)}`);
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid("signatures file is not an object");
  const schema = (value as { schema?: unknown }).schema;
  const signatures = (value as { signatures?: unknown }).signatures;
  if (schema !== 1 || !Array.isArray(signatures)) {
    throw invalid("signatures file schema is not 1; refusing to rewrite it");
  }
  for (const [index, entry] of signatures.entries()) {
    if (!isSignature(entry)) throw invalid("a signature entry is missing required fields");
    if (!isVersion(entry.cla_version)) {
      // The position only: the file is private and the run log may be public.
      throw invalid(`signature entry ${index + 1} has a malformed cla_version; expected a dotted number such as 1.0`);
    }
  }
  return { schema: 1, signatures };
}

function emptyRepository(error: unknown): boolean {
  return httpStatus(error) === 409 && /empty/i.test(errorText(error));
}

/**
 * Another writer changed the file first. An update with a stale sha answers 409; a create
 * (no sha) answers 422 when another run has just created the file.
 */
function lostRace(error: unknown, sha: string | null): boolean {
  const status = httpStatus(error);
  if (status === 409) return !emptyRepository(error);
  return status === 422 && sha === null;
}

function mapStoreError(error: unknown): ClaCheckError {
  if (emptyRepository(error)) {
    return new ClaCheckError(
      "CLA check could not read signatures (empty repository). Maintainers: see the run log.",
      errorText(error),
    );
  }
  return lookupFailed("read signatures", error);
}

/**
 * GitHub answers 404 for a missing file, but also for a repository that the token cannot see and
 * for a wrong repository or branch name. Only the first one means that nobody has signed yet.
 */
async function assertBranchReadable(octokit: Github, config: Config): Promise<void> {
  try {
    await octokit.rest.repos.getBranch({
      owner: config.signaturesOwner,
      repo: config.signaturesRepo,
      branch: config.signaturesBranch,
    });
  } catch (error) {
    if (httpStatus(error) !== 404) throw mapStoreError(error);
    throw new ClaCheckError(
      "CLA check could not read signatures (repository or branch not found). Maintainers: see the run log.",
      "the signatures repository or its branch was not found: check that cla-token can read the repository, " +
        "and the signatures-repository and signatures-branch inputs",
    );
  }
}

/**
 * The contents API answers a file over 1 MB with an empty `content` and `encoding: "none"`. The blob
 * with the same sha has the whole file, up to the 100 MB that GitHub accepts for a file.
 */
async function readBlob(octokit: Github, config: Config, sha: string): Promise<string> {
  const { data } = await octokit.rest.git.getBlob({
    owner: config.signaturesOwner,
    repo: config.signaturesRepo,
    file_sha: sha,
  });
  return data.content;
}

export async function readSignatures(
  octokit: Github,
  config: Config,
): Promise<{ sha: string | null; signatures: Signature[] }> {
  try {
    const { data } = await octokit.rest.repos.getContent({
      owner: config.signaturesOwner,
      repo: config.signaturesRepo,
      path: config.signaturesPath,
      ref: config.signaturesBranch,
    });
    if (Array.isArray(data) || !("content" in data) || typeof data.content !== "string" || typeof data.sha !== "string") {
      throw invalid("signatures path is not a file");
    }
    const content =
      "encoding" in data && data.encoding === "none" ? await readBlob(octokit, config, data.sha) : data.content;
    const text = Buffer.from(content.replace(/\n/g, ""), "base64").toString("utf8");
    return { sha: data.sha, signatures: parseFile(text).signatures };
  } catch (error) {
    if (error instanceof ClaCheckError) throw error;
    if (httpStatus(error) === 404) {
      await assertBranchReadable(octokit, config);
      return { sha: null, signatures: [] };
    }
    throw mapStoreError(error);
  }
}

function keyOf(signature: Signature): string {
  return `${signature.user_id}:${signature.cla_version}`;
}

/**
 * Append-only. When another writer won the race, re-read and keep their
 * entries. Old objects are concatenated, never rebuilt.
 */
export async function appendSignatures(
  octokit: Github,
  config: Config,
  additions: readonly Signature[],
): Promise<Signature[]> {
  let last: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    const current = await readSignatures(octokit, config);
    const have = new Set(current.signatures.map(keyOf));
    const extra = additions.filter((signature) => !have.has(keyOf(signature)));
    if (extra.length === 0) return current.signatures;
    const next: SignatureFile = { schema: 1, signatures: [...current.signatures, ...extra] };
    const content = Buffer.from(`${JSON.stringify(next, null, 2)}\n`, "utf8").toString("base64");
    const message =
      extra.length === 1
        ? `cla: record signature for ${extra[0]?.user ?? "contributor"}`
        : `cla: record ${extra.length} signatures`;
    try {
      await octokit.rest.repos.createOrUpdateFileContents({
        owner: config.signaturesOwner,
        repo: config.signaturesRepo,
        path: config.signaturesPath,
        branch: config.signaturesBranch,
        message,
        content,
        ...(current.sha ? { sha: current.sha } : {}),
      });
      return next.signatures;
    } catch (error) {
      if (lostRace(error, current.sha)) {
        last = error;
        continue;
      }
      throw mapStoreError(error);
    }
  }
  throw new ClaCheckError(
    "CLA check could not write signatures (HTTP 409). Maintainers: see the run log.",
    `gave up after ${ATTEMPTS} attempts: ${errorText(last)}`,
  );
}
