import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";

type Step = {
  uses?: string;
  run?: string;
  with?: Record<string, unknown>;
};

type Job = {
  "runs-on"?: string;
  needs?: string | string[];
  permissions?: Record<string, string>;
  steps?: Step[];
};

type Workflow = {
  on?: {
    push?: { branches?: string[]; tags?: string[] };
    pull_request?: { branches?: string[] };
  };
  permissions?: Record<string, string>;
  jobs?: Record<string, Job>;
};

export const workflowPath = (name: string) =>
  fileURLToPath(new URL(`../.github/workflows/${name}`, import.meta.url));

export const readWorkflow = (name: string) =>
  parse(readFileSync(workflowPath(name), "utf8")) as Workflow;

export const job = (workflow: Workflow, name: string): Job => {
  const found = workflow.jobs?.[name];
  if (!found) throw new Error(`Missing job: ${name}`);
  return found;
};

export const runs = (job: Job) =>
  (job.steps ?? [])
    .map((step) => step.run)
    .filter((run): run is string => Boolean(run));

describe("CI workflow", () => {
  it("verifies pull requests and pushes to main", () => {
    const workflow = readWorkflow("ci.yml");

    expect(workflow.on?.push?.branches).toContain("main");
    expect(workflow.on?.pull_request?.branches).toContain("main");
    expect(workflow.permissions).toEqual({ contents: "read" });

    const verify = job(workflow, "verify");
    expect(verify["runs-on"]).toBe("ubuntu-latest");
    expect(runs(verify)).toEqual(
      expect.arrayContaining([
        "npm ci",
        "npm test",
        "npm run typecheck",
        "npm run build",
      ]),
    );

    const setup = (verify.steps ?? []).find((step) =>
      step.uses?.startsWith("actions/setup-node@"),
    );
    expect(setup?.with).toMatchObject({ "node-version": 24, cache: "npm" });
  });
});

describe("release workflow", () => {
  it("publishes v* tags through npm Trusted Publishing", () => {
    const raw = readFileSync(workflowPath("release.yml"), "utf8");
    const workflow = readWorkflow("release.yml");

    expect(workflow.on?.push?.tags).toContain("v*");
    expect(workflow.on?.pull_request).toBeUndefined();
    expect(workflow.permissions).toEqual({ contents: "read" });

    const publish = job(workflow, "publish");
    expect(publish["runs-on"]).toBe("ubuntu-latest");
    expect(publish.permissions).toMatchObject({
      contents: "read",
      "id-token": "write",
    });
    expect(raw).not.toContain("NPM_TOKEN");

    const setup = (publish.steps ?? []).find((step) =>
      step.uses?.startsWith("actions/setup-node@"),
    );
    expect(setup?.with).toMatchObject({
      "node-version": 24,
      "registry-url": "https://registry.npmjs.org",
    });
    expect(setup?.with).not.toHaveProperty("cache");
    const commands = runs(publish);
    expect(commands).toEqual(
      expect.arrayContaining([
        "node scripts/verify-release-version.mjs",
        "npm ci",
        "npm test",
        "npm run typecheck",
        "npm run build",
        "npm publish --access public",
      ]),
    );
    expect(commands.indexOf("node scripts/verify-release-version.mjs")).toBeLessThan(
      commands.indexOf("npm publish --access public"),
    );
  });

  it("creates the GitHub Release only after publishing", () => {
    const workflow = readWorkflow("release.yml");
    const release = job(workflow, "github-release");

    expect(release.needs).toBe("publish");
    expect(release.permissions).toEqual({ contents: "write" });
    expect(runs(release).join("\n")).toContain("gh release create");
    expect(runs(release).join("\n")).toContain("--generate-notes");
  });
});
