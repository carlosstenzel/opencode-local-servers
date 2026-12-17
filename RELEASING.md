# Releasing

Releases are tag-driven. Pushing a `vX.Y.Z` tag is the only release trigger. The tag must exactly match the `package.json` version, and the release workflow checks that before publishing.

## Workflows

- `.github/workflows/ci.yml` runs `npm ci`, `npm run typecheck`, `npm test`, and `npm pack --dry-run` on pull requests and pushes to `main`.
- `.github/workflows/release.yml` runs only for `v*` tag pushes:
  - `publish` runs on `ubuntu-latest` with Node 24, verifies the tag/version pair, runs the full local gate, and publishes through npm Trusted Publishing (OIDC). It has `id-token: write`, no package-manager cache, and no `NPM_TOKEN` secret.
  - `github-release` depends on `publish`, has `contents: write`, and creates the GitHub Release with generated notes. Keeping it separate means a failed release-note step can be retried without publishing the same npm version again.

The plugin has no GUI build step: the desktop app loads the CommonJS source in `gui/` directly.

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
npm run typecheck
npm test
npm pack --dry-run
```

The package dry run must contain the GUI plugin source (`gui/plugin.toml`, `gui/init.js`, its modules, locales and icons) and `src/`, but not `test/`, `.github/`, or `scripts/`.

## Future releases

Keep the version in `package.json` and `gui/plugin.toml` in sync. From a clean working tree, use one of:

```bash
npm version patch --no-git-tag-version
npm version minor --no-git-tag-version
npm version major --no-git-tag-version
```

Then update `version = "X.Y.Z"` in `gui/plugin.toml` and commit the release. CI checks that both versions match and runs every gate.

After the release commit is merged and explicit approval is given, create the exact tag on that commit:

```bash
git tag vX.Y.Z
git push origin main
git push origin vX.Y.Z
```

Replace `vX.Y.Z` with the new version tag. Do not push or publish without explicit approval.

## Inspect and verify

Watch the release run:

```bash
gh run list --workflow=release.yml
gh run watch
```

After it succeeds, verify the published version and provenance:

```bash
npm view @carlosstenzel/opencode-local-servers version
npm view @carlosstenzel/opencode-local-servers@X.Y.Z dist.attestations
```

Also check the provenance badge on the npm package page. In a consumer project, `npm audit signatures` verifies registry signatures and provenance attestations for installed packages.

## Recovery

If npm publish succeeded but GitHub Release creation failed, rerun only the failed jobs:

```bash
gh run rerun --failed
```

Do not republish the same version. The npm publish job is separate and will not be rerun by retrying the `github-release` job.
