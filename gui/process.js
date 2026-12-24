"use strict"

const { parseElapsed, parseLsof, parseNetstat, parseSs } = require("./parsers.js")
const { buildServers } = require("./servers.js")

const PROBE_TIMEOUT_SECONDS = 5
const KILL_SETTLE_SECONDS = 0.3

const PROBES = [
  { program: "ss", args: ["-H", "-ltnp"], parse: parseSs },
  { program: "lsof", args: ["-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"], parse: parseLsof },
  { program: "netstat", args: ["-ltnp"], parse: parseNetstat },
]

function createProcessBackend(Process, wait) {
  async function run(program, args) {
    try {
      return await Process.RunAsync({
        program,
        args,
        timeout: PROBE_TIMEOUT_SECONDS,
      })
    } catch (_) {
      return null
    }
  }

  async function listeners() {
    for (const probe of PROBES) {
      const output = await run(probe.program, probe.args)
      if (output && output.ok) return probe.parse(output.stdout)
    }
    return []
  }

  let homePromise = null
  function homeDir() {
    if (!homePromise) {
      homePromise = (async () => {
        for (const variable of ["HOME", "USERPROFILE"]) {
          const output = await run("printenv", [variable])
          if (output && output.ok) {
            const value = String(output.stdout || "").trim()
            if (value) return value
          }
        }
        return ""
      })()
    }
    return homePromise
  }

  async function cwdOf(pid) {
    if (!pid || pid <= 0) return ""
    const output = await run("readlink", ["-f", `/proc/${pid}/cwd`])
    if (!output || !output.ok) return ""
    return String(output.stdout || "").trim()
  }

  async function uptimeOf(pid) {
    if (!pid || pid <= 0) return null
    const elapsed = await run("ps", ["-o", "etimes=", "-p", String(pid)])
    if (elapsed && elapsed.ok) {
      const parsed = parseElapsed(elapsed.stdout)
      if (parsed != null) return parsed
    }
    const legacy = await run("ps", ["-o", "etime=", "-p", String(pid)])
    if (!legacy || !legacy.ok) return null
    return parseElapsed(legacy.stdout)
  }

  async function list() {
    const found = await listeners()
    const cwds = new Map()
    const uptimes = new Map()
    for (const item of found) {
      if (!item.pid || cwds.has(item.pid)) continue
      cwds.set(
        item.pid,
        cwdOf(item.pid).catch(() => ""),
      )
      uptimes.set(
        item.pid,
        uptimeOf(item.pid).catch(() => null),
      )
    }
    const resolved = await Promise.all(
      [...cwds.entries()].map(async ([pid, pending]) => ({
        pid,
        directory: await pending,
        uptimeSeconds: await uptimes.get(pid),
      })),
    )
    const directories = new Map()
    const uptimeByPid = new Map()
    for (const item of resolved) {
      directories.set(item.pid, item.directory)
      uptimeByPid.set(item.pid, item.uptimeSeconds)
    }
    const home = await homeDir()
    return buildServers(found, directories, home, uptimeByPid)
  }

  async function stop(pid, port) {
    if (!Number.isInteger(pid) || pid <= 1 || !Number.isInteger(port)) {
      return { ok: false, code: "invalid" }
    }
    const current = await list()
    const match = current.find((server) => server.pid === pid && server.port === port)
    if (!match || match.kind !== "dev") {
      return { ok: false, code: "notFound" }
    }
    const killed = await run("kill", ["-TERM", String(pid)])
    if (!killed || !killed.ok) {
      const detail = (killed && (killed.error || killed.stderr)) || "kill failed"
      return { ok: false, code: "failed", error: String(detail).trim() }
    }
    await wait(KILL_SETTLE_SECONDS)
    const after = await list()
    if (after.some((server) => server.pid === pid && server.port === port)) {
      return { ok: true, code: "still", pid, port }
    }
    return { ok: true, code: "ended", pid, port }
  }

  return { list, stop }
}

module.exports = { createProcessBackend }
