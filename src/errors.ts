export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

/** A handled check failure. The job stays green and the commit status carries `description`. */
export class ClaCheckError extends Error {
  readonly description: string;

  constructor(description: string, detail?: string) {
    super(detail ?? description);
    this.name = "ClaCheckError";
    this.description = description.length <= 140 ? description : `${description.slice(0, 139)}…`;
  }
}

/**
 * A GitHub request that failed after the client's own retries. `action` completes "CLA check could
 * not …"; the full reason goes to the run log, because the status text is public and short.
 */
export function lookupFailed(action: string, error: unknown, detail?: string): ClaCheckError {
  if (error instanceof ClaCheckError) return error;
  const status = httpStatus(error);
  const reason = status === undefined ? "" : ` (HTTP ${status})`;
  return new ClaCheckError(
    `CLA check could not ${action}${reason}. Maintainers: see the run log.`,
    detail ? `${detail}: ${errorText(error)}` : errorText(error),
  );
}

export function httpStatus(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status: unknown }).status;
    if (typeof status === "number") return status;
  }
  return undefined;
}

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}
