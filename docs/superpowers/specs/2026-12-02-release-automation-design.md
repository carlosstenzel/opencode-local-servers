# Release Automation Implementation Design

## Intent and why

Make releases of `@carlosstenzel/opencode-local-servers` reproducible and safer: a tag should publish exactly the version it names, only after the same checks that protect ordinary changes. The repository owner wants repository tags/releases and npm publication driven by GitHub Actions, without a long-lived npm token.

## Current state

- Package: `@carlosstenzel/opencode-local-servers` version `0.1.2`; npm `latest` is `0.1.2`.
- Repository: `https://github.com/carlosstenzel/opencode-local-servers`; no tags and no `.github/workflows`.
- Local `main` contains two approved, unpushed commits for parser tests and UI/accessibility fixes.
- The next release is `0.1.3` because it adds backward-compatible fixes and tests.
- `package-lock.json` exists and must be kept in sync by the release version bump.
- The owner has uncommitted README changes; they are not part of this work and must not be staged or reverted.

## Goals

- Run `npm test`, `npm run typecheck`, and `npm run build` on pull requests and pushes to `main`.
- Publish to npm only from a GitHub-hosted runner when a `vX.Y.Z` tag is pushed.
- Reject a release if the tag and `package.json` version disagree.
- Use npm Trusted Publishing (OIDC), including automatic provenance, instead of an `NPM_TOKEN` secret.
- Create a GitHub Release after a successful npm publish, with generated release notes.
- Document the one-time npmjs.com setup and the repeatable maintainer release commands.

## Non-goals

- No Release Please, Changesets, changelog bot, or automated version-bump PR.
- No automatic version bumping inside CI.
- No multi-package/monorepo release orchestration.
- No publishing from a developer machine as part of the normal path.
- No changes to plugin runtime behavior.

## Anti-goals

- Never publish a version different from the pushed tag.
- Never publish without running the tests and typecheck.
- Never store a long-lived npm write token in the repository.
- Never silently include the owner's unrelated working-tree changes in release commits.

## Constraints

- Node `24` in CI (the local runtime is Node `24.21.0` and npm `11.21.1`; trusted publishing needs npm `>=11.5.1` and Node `>=22.14.0`).
- GitHub-hosted `ubuntu-latest` runners; npm trusted publishing does not support self-hosted runners.
- The trusted-publisher workflow filename must be exactly `release.yml`.
- `package.json` `repository.url` must continue to match `https://github.com/carlosstenzel/opencode-local-servers`.
- External actions (push, tag push, npm trusted-publisher setup, publication) require explicit owner confirmation at execution time.

## Approaches considered

1. **Tag-driven workflow with npm Trusted Publishing (chosen)** — a maintainer creates a version commit/tag; a tag workflow validates, publishes and creates the GitHub Release. Simple and auditable, with short-lived OIDC credentials.
2. **Release Please** — automates release PRs and changelogs from Conventional Commits. More machinery and an extra PR step than this single-maintainer package needs.
3. **Changesets** — explicit per-change release notes and versioning. Useful with many contributors, but unnecessary ceremony here.

## Chosen design

### Workflows

- `.github/workflows/ci.yml`
  - Triggers: `pull_request` and `push` to `main`.
  - Permissions: `contents: read`.
  - Steps: checkout, setup Node 24 with npm cache, `npm ci`, `npm test`, `npm run typecheck`, `npm run build`.
- `.github/workflows/release.yml`
  - Trigger: `push` of tags matching `v*`.
  - Job `publish`:
    - Permissions: `contents: read` and `id-token: write` (npm OIDC).
    - Steps: checkout, setup Node 24 with `registry-url: https://registry.npmjs.org` and no package-manager cache, `npm ci`, verify `v$(package.json version)` equals the pushed tag, run tests/typecheck/build, and `npm publish --access public`.
    - npm CLI detects the GitHub OIDC environment and publishes without `NODE_AUTH_TOKEN`; provenance is generated automatically for this public package from this public repository.
  - Job `github-release`:
    - Depends on `publish`; permissions: `contents: write`.
    - Checks out the repository and creates the GitHub Release with `gh release create --verify-tag --generate-notes`, authenticated by `GITHUB_TOKEN`.
    - Keeping this as a separate job means retrying a failed GitHub Release step does not rerun the npm publish job.

### Version and tag convention

- Version source of truth: `package.json`.
- Tag format: `vX.Y.Z` (for example `v0.1.3`).
- A release starts locally with `npm version patch` (or `minor`/`major` when appropriate), which updates only `package.json` and `package-lock.json`, creates the release commit, and creates the tag.
- The maintainer pushes `main` first. After the workflow exists on GitHub and the npm trusted publisher is configured, the maintainer pushes the tag to trigger publication.
- GitHub Release notes are generated from merged/pushed commit history; no separate changelog file is introduced.

### One-time npmjs.com setup

In the package settings for `@carlosstenzel/opencode-local-servers`, configure Trusted Publisher with:

- Provider: GitHub Actions
- Organization/user: `carlosstenzel`
- Repository: `opencode-local-servers`
- Workflow filename: `release.yml`
- Environment: empty
- Allowed action: `npm publish`

The first trusted publish must happen within two days of creating this configuration. After it succeeds, the owner may restrict traditional token publishing in npm package settings.

### Documentation

Add root `RELEASING.md` with the trusted-publisher fields, the local version/tag commands, the push order, and how to inspect the Actions run and verify npm provenance. This file is repository documentation and is not added to the npm package `files` list.

### Verification

- Local: YAML parse/lint, `npm test`, `npm run typecheck`, `npm run build`, `npm pack --dry-run`.
- Pre-push review: confirm the diff contains only workflows and release documentation; owner README changes remain unstaged.
- Post-push (only with owner confirmation): watch the release workflow, confirm npm `latest` becomes `0.1.3`, and confirm the GitHub Release and provenance exist.

## Review focus

- Tag/version mismatch must fail before `npm publish`.
- Missing `id-token: write`, a different workflow filename, or a non-GitHub-hosted runner breaks OIDC and must not be introduced.
- A failed GitHub Release step must not cause an accidental second npm publish on retry.
- Release commits must stage only version files, never the owner's README edits.
- The first trusted-publisher configuration has a two-day validation window; execution order must account for it.

## Left to the builder

Exact step names, shell quoting, action patch/minor versions within the selected major versions, and the precise wording of `RELEASING.md` are implementation choices. The builder must preserve all values and boundaries above.