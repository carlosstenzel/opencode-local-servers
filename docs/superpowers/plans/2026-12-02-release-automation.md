# Release Automation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add GitHub Actions CI and a tag-driven npm Trusted Publishing release flow for version 0.1.3, without pushing, tagging, or publishing during this local implementation phase.

**Architecture:** `ci.yml` verifies every pull request and push to `main`. A separate `release.yml` runs only for `v*` tags, verifies the tag against `package.json` with a tested Node script, publishes through npm OIDC, and only then creates the GitHub Release. The npm publish job and GitHub Release job are separate so a failed release-note step can be retried without republishing the package.

**Tech Stack:** GitHub Actions, Node 24, npm Trusted Publishing/OIDC, `gh` CLI, Vitest 5, `yaml` 2.9.1 as a dev-only workflow parser, `action-validator` for workflow schema checks.

**Spec:** `docs/superpowers/specs/2026-12-02-release-automation-design.md`

## Global Constraints

- Local implementation only: do not push, create git tags, publish to npm, or create GitHub Releases in this phase.
- Preserve the owner's uncommitted `README.md` and `README-pt-br.md` edits; never stage or overwrite them.
- `ci.yml` runs on pull requests and pushes to `main`; `release.yml` runs only on `v*` tag pushes.
- `release.yml` uses `ubuntu-latest`, Node 24, npm Trusted Publishing with `id-token: write`, and no `NPM_TOKEN` secret; it must not enable a package-manager cache.
- The release tag must exactly equal `v` plus the `package.json` version; the next version is `0.1.3`.
- The GitHub Release job must depend on the npm publish job and use `contents: write` only there.
- `yaml` is a dev-only test dependency; tests and workflow files must not ship in the npm package.

## Review Focus

- A tag/version mismatch must fail before `npm publish`; pinned by `tests/release-version.test.ts` in Task 2.
- A workflow that accidentally uses `NPM_TOKEN` or omits OIDC permission must fail structural checks; pinned by `tests/workflows.test.ts` in Task 2.
- A retry of GitHub Release creation must not republish npm; pinned by the separate `github-release.needs: publish` assertion in Task 2.
- A CI edit that stops running on PRs or drops a verification command must fail structural checks; pinned by `tests/workflows.test.ts` in Task 1.
- YAML that parses but violates GitHub's workflow schema must fail the `action-validator` check in both tasks.

---

### Task 1: Add CI Workflow and Structural Workflow Tests

**Files:**
- Modify: `package.json`, `package-lock.json` (add dev-only `yaml`)
- Create: `tests/workflows.test.ts`
- Create: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: existing `npm test`, `npm run typecheck`, and `npm run build` scripts.
- Produces: workflow test helpers `workflowPath`, `readWorkflow`, `job`, and `runs`, reused by Task 2.

- [ ] **Step 1: Install the dev-only YAML parser**

Run: `npm install --save-dev yaml@^2.9.1`
Expected: `package.json` and `package-lock.json` contain `yaml`; no runtime dependency is added.

- [ ] **Step 2: Write the failing CI workflow test**

Create `tests/workflows.test.ts`:

```ts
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
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run tests/workflows.test.ts`
Expected: FAIL with `ENOENT` for `.github/workflows/ci.yml`.

- [ ] **Step 4: Create `.github/workflows/ci.yml`**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

permissions:
  contents: read

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run typecheck
      - run: npm run build
```

- [ ] **Step 5: Run the focused test and workflow schema validation**

Run: `npx vitest run tests/workflows.test.ts`
Expected: PASS.

Run: `npx --yes @action-validator/cli@0.6.0 .github/workflows/ci.yml`
Expected: exits 0 with no schema errors.

- [ ] **Step 6: Run the full local gate**

Run: `npm test && npm run typecheck && npm run build`
Expected: all 10 tests pass (9 parser tests plus 1 workflow test), typecheck exits 0, build exits 0.

- [ ] **Step 7: Commit**

```bash
git add .github/workflows/ci.yml tests/workflows.test.ts package.json package-lock.json
git commit -m "ci: add verification workflow"
```

### Task 2: Add Trusted Publishing Release Flow and 0.1.3 Metadata

**Files:**
- Create: `scripts/verify-release-version.mjs`
- Create: `tests/release-version.test.ts`
- Modify: `tests/workflows.test.ts` (append release workflow tests)
- Create: `.github/workflows/release.yml`
- Create: `RELEASING.md`
- Modify: `package.json`, `package-lock.json` (version `0.1.3`)

**Interfaces:**
- Consumes: `workflowPath`, `readWorkflow`, `job`, and `runs` from `tests/workflows.test.ts`; `scripts/verify-release-version.mjs` is invoked by `release.yml`.
- Produces: a release workflow that publishes with OIDC and a GitHub Release job that can be retried independently.

- [ ] **Step 1: Write the failing release-version tests**

Create `tests/release-version.test.ts`:

```ts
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
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run tests/release-version.test.ts`
Expected: FAIL because `scripts/verify-release-version.mjs` does not exist.

- [ ] **Step 3: Implement `scripts/verify-release-version.mjs`**

```js
import { readFileSync } from "node:fs";

const tag = process.env.GITHUB_REF_NAME;
if (!tag) {
  console.error("GITHUB_REF_NAME is required (expected a v* tag).");
  process.exit(1);
}

const version = JSON.parse(
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
const expectedTag = `v${version}`;

if (tag !== expectedTag) {
  console.error(
    `Tag ${tag} does not match package.json version ${version}; expected ${expectedTag}.`,
  );
  process.exit(1);
}

console.log(`Releasing ${expectedTag}.`);
```

- [ ] **Step 4: Run the release-version tests to verify they pass**

Run: `npx vitest run tests/release-version.test.ts`
Expected: 2/2 PASS.

- [ ] **Step 5: Append the failing release workflow tests**

Append to `tests/workflows.test.ts`:

```ts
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
    expect(runs(publish)).toEqual(
      expect.arrayContaining([
        "node scripts/verify-release-version.mjs",
        "npm ci",
        "npm test",
        "npm run typecheck",
        "npm run build",
        "npm publish --access public",
      ]),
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
```

- [ ] **Step 6: Run the workflow tests to verify they fail**

Run: `npx vitest run tests/workflows.test.ts`
Expected: FAIL with `ENOENT` for `.github/workflows/release.yml`.

- [ ] **Step 7: Create `.github/workflows/release.yml`**

```yaml
name: Release

on:
  push:
    tags:
      - "v*"

permissions:
  contents: read

jobs:
  publish:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      id-token: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          registry-url: https://registry.npmjs.org
      - run: npm ci
      - run: node scripts/verify-release-version.mjs
      - run: npm test
      - run: npm run typecheck
      - run: npm run build
      - run: npm publish --access public

  github-release:
    needs: publish
    runs-on: ubuntu-latest
    permissions:
      contents: write
    steps:
      - uses: actions/checkout@v4
      - name: Create GitHub Release
        env:
          GH_TOKEN: ${{ github.token }}
        run: gh release create "$GITHUB_REF_NAME" --verify-tag --generate-notes --title "$GITHUB_REF_NAME"
```

- [ ] **Step 8: Run the workflow tests and schema validation**

Run: `npx vitest run tests/workflows.test.ts`
Expected: 3/3 PASS.

Run: `npx --yes @action-validator/cli@0.6.0 .github/workflows/release.yml`
Expected: exits 0 with no schema errors.

- [ ] **Step 9: Write `RELEASING.md`**

Document, in English:

- The tag-driven release flow and the separate publish/GitHub Release jobs.
- One-time npmjs.com Trusted Publisher setup: provider `GitHub Actions`, owner `carlosstenzel`, repository `opencode-local-servers`, workflow filename `release.yml`, environment blank, allowed action `npm publish`; complete the first trusted publish within two days.
- Release steps: run the local gate. For the already-prepared `0.1.3` metadata, create tag `v0.1.3` on the release commit after approval. For future releases, use `npm version patch` (or `minor`/`major`), which updates `package.json` and `package-lock.json`, creates the release commit, and creates the tag. Push `main` first, then the tag, only after explicit owner approval.
- The workflow's exact tag/version check and the fact that pushing a tag is the only release trigger.
- Recovery: if npm publish succeeded but GitHub Release creation failed, rerun only the failed `github-release` job (for example `gh run rerun --failed`); do not republish the same version.

- [ ] **Step 10: Bump the local version metadata**

Run: `npm version 0.1.3 --no-git-tag-version`
Expected: `package.json` and the root `package-lock.json` entry both report `0.1.3`; no tag is created.

Run: `node -p "require('./package.json').version + ' / ' + require('./package-lock.json').packages[''].version"`
Expected: `0.1.3 / 0.1.3`.

- [ ] **Step 11: Run the complete local gate**

Run: `npm test && npm run typecheck && npm run build && npm pack --dry-run --json`
Expected: all 14 tests pass (9 parser tests, 3 workflow tests, 2 release-version tests), typecheck/build pass, and the dry-run package contains `dist/gui-experimental.cjs` plus `src` files but no `tests`, `.github`, or `scripts` entries.

- [ ] **Step 12: Commit**

```bash
git add .github/workflows/release.yml scripts/verify-release-version.mjs tests/workflows.test.ts tests/release-version.test.ts RELEASING.md package.json package-lock.json docs/superpowers/specs/2026-12-02-release-automation-design.md docs/superpowers/plans/2026-12-02-release-automation.md
git commit -m "ci: add trusted publishing release workflow"
```