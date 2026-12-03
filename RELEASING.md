# Releasing

Releases are tag-driven. Pushing a `vX.Y.Z` tag is the only release trigger. The tag must exactly match the `package.json` version, and the release workflow checks that before publishing.

## Workflows

- `.github/workflows/ci.yml` runs `npm ci`, `npm test`, `npm run typecheck`, and `npm run build` on pull requests and pushes to `main`.
- `.github/workflows/release.yml` runs only for `v*` tag pushes:
  - `publish` runs on `ubuntu-latest` with Node 24, verifies the tag/version pair, runs the full local gate, and publishes through npm Trusted Publishing (OIDC). It has `id-token: write`, no package-manager cache, and no `NPM_TOKEN` secret.
  - `github-release` depends on `publish`, has `contents: write`, and creates the GitHub Release with generated notes. Keeping it separate means a failed release-note step can be retried without publishing the same npm version again.

## One-time npm Trusted Publisher setup

In the npmjs.com settings for `@carlosstenzel/opencode-local-servers`, configure the Trusted Publisher with:

- Provider: `GitHub Actions`
- Organization/user: `carlosstenzel`
- Repository: `opencode-local-servers`
- Workflow filename: `release.yml`
- Environment: leave blank
- Allowed action: `npm publish`

The repository's `package.json` `repository.url` must continue to match `https://github.com/carlosstenzel/opencode-local-servers`. Complete the first trusted publish within two days of creating the npm configuration. After it succeeds, traditional token publishing can be restricted in the npm package settings.

## Local verification

Run from the repository root before any release:

```bash
npm ci
npm test
npm run typecheck
npm run build
npm pack --dry-run
```

The package dry run must contain the built `dist/gui-experimental.cjs` and source files, but not `tests`, `.github`, or `scripts`.

## Releasing 0.1.3

The `0.1.3` version metadata is prepared locally, but no tag is created during local implementation. After explicit approval and after the Trusted Publisher is configured:

1. Confirm the working tree contains only the approved release commits.
2. Create the release commit if it does not already exist.
3. Create the exact tag on that commit:

   ```bash
   git tag v0.1.3
   ```

4. Push `main` first, then the tag:

   ```bash
   git push origin main
   git push origin v0.1.3
   ```

The tag push starts the release workflow. The verify script rejects any tag other than `v` plus the `package.json` version before `npm publish` runs.

## Future releases

From a clean working tree, use one of:

```bash
npm version patch
npm version minor
npm version major
```

`npm version` updates `package.json` and `package-lock.json`, creates the release commit, and creates the matching tag. Push `main` first, then push the tag:

```bash
git push origin main
git push origin vX.Y.Z
```

Replace `vX.Y.Z` with the tag that was created. Do not push or publish without explicit approval.

## Inspect and verify

Watch the release run:

```bash
gh run list --workflow=release.yml
gh run watch
```

After it succeeds, verify the published version and provenance:

```bash
npm view @carlosstenzel/opencode-local-servers version
npm view @carlosstenzel/opencode-local-servers@0.1.3 dist.attestations
```

Also check the provenance badge on the npm package page. In a consumer project, `npm audit signatures` verifies registry signatures and provenance attestations for installed packages.

## Recovery

If npm publish succeeded but GitHub Release creation failed, rerun only the failed jobs:

```bash
gh run rerun --failed
```

Do not republish the same version. The npm publish job is separate and will not be rerun by retrying the `github-release` job.
