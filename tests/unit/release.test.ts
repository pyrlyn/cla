import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

/** The release workflow takes the version from package.json; everything a caller reads has to agree with it. */
describe("release version", () => {
  const { version } = JSON.parse(read("package.json")) as { version: string };

  it("is the same in the lockfile", () => {
    const lock = JSON.parse(read("package-lock.json")) as { version: string; packages: Record<string, { version?: string }> };
    expect([lock.version, lock.packages[""]?.version]).toEqual([version, version]);
  });

  it("is the one the README pins", () => {
    const pins = [...read("README.md").matchAll(/uses: pyrlyn\/cla@\S+ # (\S+)/g)].map((match) => match[1]);
    expect(pins).toEqual([`v${version}`]);
  });
});
