import { test } from "node:test"
import assert from "node:assert/strict"
import { readFileSync, existsSync } from "node:fs"
import { fileURLToPath } from "node:url"

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf-8")

const manifest = read("../gui/plugin.toml")
const init = read("../gui/init.js")
const processFile = read("../gui/process.js")
const serversFile = read("../gui/servers.js")
const packageJson = JSON.parse(read("../package.json"))
const en = JSON.parse(read("../gui/locales/en.json"))
const pt = JSON.parse(read("../gui/locales/pt.json"))

test("manifest targets the new desktop GUI plugin contract", () => {
  assert.match(manifest, /^id = "local-servers"$/m)
  assert.match(manifest, /^name = "Local Servers"$/m)
  assert.match(manifest, /^version = "\d+\.\d+\.\d+"$/m)
  assert.match(manifest, /^contract = "1\.21"$/m)
  assert.match(manifest, /^entry = "init\.js"$/m)
  assert.match(manifest, /^capabilities = \["process"\]$/m)
  assert.equal(
    manifest.match(/^version = "([^"]+)"$/m)?.[1],
    packageJson.version,
  )
  assert.equal(packageJson.exports["./gui-experimental"], "./gui/plugin.toml")
  assert.ok(packageJson.files.includes("gui"))
  assert.equal(packageJson.exports["./rpc"], undefined)
  assert.equal(packageJson.scripts.build, undefined)
  assert.equal(packageJson.scripts.prepack, "npm run typecheck && npm test")
  assert.ok(packageJson.scripts.typecheck.includes("gui/tsconfig.json"))
})

test("legacy Electron and Vite GUI dependencies are gone", () => {
  const deps = { ...packageJson.dependencies, ...packageJson.devDependencies }
  for (const name of ["solid-js", "vite", "vite-plugin-solid", "vitest", "yaml", "effect"]) {
    assert.equal(deps[name], undefined, `unexpected legacy dependency ${name}`)
  }
  assert.ok(packageJson.dependencies["@opencode/plugin"])
  assert.ok(packageJson.dependencies["@opencode/plugin"].startsWith("^2.6"))
})

test("GUI plugin is CommonJS and uses the new window API", () => {
  assert.match(init, /require\("@opencode\/plugin"\)/)
  assert.match(init, /require\("@opencode\/ui"\)/)
  assert.match(init, /plugin\.defineWindow\(/)
  assert.match(init, /module\.exports =/)
  assert.equal(/solid-js|@opencode\/plugin\/gui|\bimport\s|\bexport\s/.test(init), false)
  assert.equal(/\.css\b|style\.ts/.test(init), false)
  assert.equal(existsSync(fileURLToPath(new URL("../src/gui.tsx", import.meta.url))), false)
  assert.equal(existsSync(fileURLToPath(new URL("../src/style.ts", import.meta.url))), false)
  assert.equal(existsSync(fileURLToPath(new URL("../dist/gui-experimental.cjs", import.meta.url))), false)
})

test("plugin contributes the panel, menu, slots, pill and commands", () => {
  for (const method of ["AddPanel", "AddMenuItem", "AddSlot", "AddComposerPill", "AddCommand"]) {
    assert.ok(init.includes(`ctx.${method}(`), `missing ctx.${method}`)
  }
  assert.ok(init.includes('at: "session.panel.end"'))
  assert.ok(init.includes('at: "session.location.menu"'))
  assert.ok(init.includes('menu: "session.panel"'))
  assert.ok(init.includes("mobile:"))
  assert.ok(init.includes("fallback: true"))
  for (const id of ['id: "open"', 'id: "refresh"', 'id: "stop"']) {
    assert.ok(init.includes(id), `missing command ${id}`)
  }
})

test("discovery runs through the capability-backed Process service", () => {
  assert.ok(init.includes('ctx.GetService("Process")'))
  assert.ok(init.includes("createProcessBackend(Process"))
  assert.ok(processFile.includes("Process.RunAsync("))
  for (const program of ['"ss"', '"lsof"', '"netstat"', '"readlink"', '"ps"', '"kill"']) {
    assert.ok(processFile.includes(program), `missing process program ${program}`)
  }
  assert.ok(processFile.includes("etimes=") && processFile.includes("etime="))
  assert.ok(processFile.includes("-H") && processFile.includes("-ltnp"))
  assert.ok(processFile.includes("-nP") && processFile.includes("-F") && processFile.includes("pcn"))
  assert.ok(processFile.includes("kill") && processFile.includes("-TERM"))
  assert.equal(/child_process|execFile|execSync|node:fs|node:os/.test(init + processFile), false)
  assert.equal(/shell:\s*true/.test(init + processFile), false)
  assert.equal(manifest.includes("network"), false)
  assert.equal(manifest.includes("server-write"), false)
})

test("stop validates the pid and re-checks the dev listener before killing", () => {
  assert.ok(processFile.includes("!Number.isInteger(pid) || pid <= 1"))
  assert.ok(processFile.includes("match.kind !== \"dev\""))
  assert.ok(processFile.includes("after.some("))
  assert.ok(init.includes("if (!server.pid || server.kind !== \"dev\") return"))
  assert.ok(init.includes("Dialog.ConfirmAsync("))
  assert.ok(init.includes("clearLabel") === false)
})

test("auto refresh pauses when hidden and uses task.delay", () => {
  assert.ok(init.includes("const REFRESH_SECONDS = 8"))
  assert.ok(init.includes("task.delay(REFRESH_SECONDS"))
  assert.ok(init.includes("App.VisibilityChanged"))
  assert.ok(init.includes("if (disposed || !auto || !visible) return"))
  assert.ok(init.includes("function stopTimer()"))
  assert.ok(init.includes('ui.text(I18n.T("servers.auto")'))
  assert.ok(init.includes('id: "open-panel"'))
})

test("the GUI uses semantic color tokens only", () => {
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(init), false, "no hard-coded hex colors in the GUI")
  assert.ok(init.includes('fill: "bg-base"'))
  assert.ok(init.includes('color: "text-base"'))
  assert.ok(init.includes('hover: "surface-hover"'))
  assert.ok(init.includes('fill: "status-success"') || init.includes('"status-success"'))
  assert.ok(init.includes('"status-danger"'))
  assert.ok(init.includes('"surface-press"'))
})

test("URL opening only accepts http and https", () => {
  assert.ok(serversFile.includes("protocol !== \"http:\" && protocol !== \"https:\""))
  assert.ok(init.includes("validateUrl(url)"))
  assert.ok(init.includes("System.OpenExternal("))
  assert.ok(init.includes("System.CopyText("))
})

test("locale catalogs have the same keys, placeholders and non-empty copy", () => {
  const enKeys = Object.keys(en).sort()
  const ptKeys = Object.keys(pt).sort()
  assert.deepEqual(ptKeys, enKeys)
  assert.ok(enKeys.length > 25)

  const placeholders = (value: string) => [...value.matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]).sort()

  for (const key of enKeys) {
    assert.equal(typeof en[key], "string", `${key} en`)
    assert.equal(typeof pt[key], "string", `${key} pt`)
    assert.ok(en[key].length > 0, `${key} en empty`)
    assert.ok(pt[key].length > 0, `${key} pt empty`)
    assert.deepEqual(placeholders(pt[key]), placeholders(en[key]), `${key} placeholders differ`)
  }
  assert.ok(en["servers.count"].includes("{{count}}"))
  assert.ok(en["servers.uptime"].includes("{{time}}"))
  assert.ok(pt["servers.uptime"].includes("{{time}}"))
  assert.ok(init.includes('I18n.T("servers.uptime"'))
  assert.ok(en["servers.stop.confirm"].includes("{{port}}"))
  assert.ok(en["servers.stop.detail"].includes("{{name}}"))
  assert.ok(en["servers.stop.detail"].includes("{{command}}"))
  assert.ok(en["servers.stop.detail"].includes("{{pid}}"))
})

test("local icons are sanitized currentColor SVGs", () => {
  for (const icon of ["globe", "refresh", "copy", "stop", "open", "alert"]) {
    const path = `../gui/icons/${icon}.svg`
    assert.ok(existsSync(fileURLToPath(new URL(path, import.meta.url))), `missing ${path}`)
    const svg = read(path)
    assert.ok(svg.includes("<svg"))
    assert.ok(svg.includes("viewBox="))
    assert.ok(svg.includes("currentColor"))
    assert.equal(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/.test(svg), false)
    assert.equal(/<script|<foreignObject|\son\w+=/i.test(svg), false)
  }
})
