import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = fileURLToPath(
  new URL("../scripts/verify-release-version.mjs", import.meta.url),
);
const root = fileURLToPath(new URL("..", import.meta.url));
const version = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version as string;

const run = (tag: string) =>
  spawnSync(process.execPath, [script], {
    cwd: root,
    env: { ...process.env, GITHUB_REF_NAME: tag },
    encoding: "utf8",
  });

describe("verify-release-version", () => {
  it("accepts a v tag matching package.json", () => {
    const result = run(`v${version}`);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(version);
  });

  it("rejects a tag that differs from package.json", () => {
    const result = run("v0.0.0-mismatch");

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("does not match package.json version");
  });
});
