import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const ciPath = fileURLToPath(new URL("../.github/workflows/ci.yml", import.meta.url))
const releasePath = fileURLToPath(new URL("../.github/workflows/release.yml", import.meta.url))

function readWorkflow(path: string) {
  return readFileSync(path, "utf-8")
}

test("CI installs dependencies and runs every verification gate", () => {
  const ci = readWorkflow(ciPath)
  const commands = ["npm ci", "npm run typecheck", "npm test", "npm pack --dry-run"]

  for (const command of commands) {
    assert.ok(ci.includes(command), `CI workflow must run ${command}`)
  }
  assert.ok(ci.includes("actions/checkout@v6"))
  assert.ok(ci.includes("actions/setup-node@v6"))
  assert.ok(ci.includes("node-version: 24"))
  assert.ok(ci.includes("cache: npm"))
  assert.equal(ci.includes("npm run build"), false, "CI no longer needs a GUI bundle build")
})

test("release uses OIDC to publish npm and GitHub releases", () => {
  const release = readWorkflow(releasePath)
  const required = [
    "id-token: write",
    "registry-url: https://registry.npmjs.org",
    "npm@^11.5.1",
    "npm publish --access public",
    "gh release create",
  ]

  for (const value of required) {
    assert.ok(release.includes(value), `release workflow must contain ${value}`)
  }
  assert.equal(release.includes("npm run build"), false, "release no longer needs a GUI bundle build")
  assert.ok(release.includes("npm pack --dry-run"))
})

test("release does not configure an npm auth token", () => {
  const release = readWorkflow(releasePath)

  assert.equal(release.includes("NODE_AUTH_TOKEN"), false)
  assert.equal(release.includes("NPM_TOKEN"), false)
})

test("release validates the tag before publishing to npm", () => {
  const release = readWorkflow(releasePath)
  const validation = "node scripts/verify-release-version.mjs"
  const publish = "npm publish"
  const validationIndex = release.indexOf(validation)
  const publishIndex = release.indexOf(publish)

  assert.notEqual(validationIndex, -1, "release workflow must validate the tag")
  assert.notEqual(publishIndex, -1, "release workflow must publish to npm")
  assert.ok(validationIndex < publishIndex, "tag validation must run before npm publish")
})

test("CI and release run on supported Node and action versions", () => {
  for (const path of [ciPath, releasePath]) {
    const workflow = readWorkflow(path)
    assert.ok(workflow.includes("actions/checkout@v6"))
    assert.ok(workflow.includes("actions/setup-node@v6"))
    assert.ok(workflow.includes("node-version: 24"))
  }
})
