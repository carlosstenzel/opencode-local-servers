"use strict"

const { parseLsof, parseNetstat, parseSs } = require("./parsers.js")

function basenameOf(path) {
  const value = String(path == null ? "" : path).replace(/[\\/]+$/, "")
  if (!value) return ""
  const parts = value.split(/[\\/]/)
  return parts[parts.length - 1] || ""
}

function uniqueListeners(listeners) {
  const seen = new Set()
  const unique = []
  for (const item of Array.isArray(listeners) ? listeners : []) {
    const id = `${item.port}:${item.pid}`
    if (seen.has(id)) continue
    seen.add(id)
    unique.push(item)
  }
  return unique
}

function formatUptime(seconds) {
  if (seconds == null || seconds === "") return ""
  const value = Number(seconds)
  if (!Number.isFinite(value) || value < 0) return ""
  const total = Math.floor(value)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`
  if (minutes > 0) return rest > 0 ? `${minutes}m ${rest}s` : `${minutes}m`
  return `${rest}s`
}

function buildServers(listeners, cwdByPid, home, uptimeByPid) {
  const lookup = (pid) => {
    if (!cwdByPid) return ""
    if (typeof cwdByPid.get === "function") return cwdByPid.get(pid) || ""
    return cwdByPid[pid] || ""
  }
  const lookupUptime = (pid) => {
    if (!uptimeByPid) return null
    const raw =
      typeof uptimeByPid.get === "function" ? uptimeByPid.get(pid) : uptimeByPid[pid]
    if (raw == null || raw === "" || typeof raw === "boolean") return null
    const value = Number(raw)
    return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null
  }
  const homeDir = String(home == null ? "" : home).trim()
  const servers = uniqueListeners(listeners).map((item) => {
    const directory = String(lookup(item.pid) || "").trim()
    const resolved = directory !== "" && directory !== "/"
    const meaningful = resolved && directory !== homeDir
    const name = (meaningful && basenameOf(directory)) || item.command || `:${item.port}`
    return {
      id: `${item.port}:${item.pid}`,
      name,
      port: item.port,
      url: `http://localhost:${item.port}`,
      pid: item.pid,
      command: item.command || "",
      directory,
      uptimeSeconds: lookupUptime(item.pid),
      kind: resolved && item.port >= 3000 && item.port <= 9999 ? "dev" : "system",
    }
  })
  return servers.sort((a, b) =>
    a.kind === b.kind ? a.port - b.port || a.pid - b.pid : a.kind === "dev" ? -1 : 1,
  )
}

function validateUrl(value) {
  const text = typeof value === "string" ? value.trim() : ""
  if (!text) return { ok: false, text: "URL is empty" }
  if (/[\u0000-\u001f\s]/.test(text)) {
    return { ok: false, text: "URL contains whitespace or control characters" }
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(text)
  const protocol = scheme ? `${scheme[1].toLowerCase()}:` : ""
  if (protocol !== "http:" && protocol !== "https:") {
    return { ok: false, text: `unsupported protocol: ${protocol || "none"}` }
  }
  if (!/^https?:\/\/[^/]+/i.test(text)) {
    return { ok: false, text: "URL has no host" }
  }
  return { ok: true, text }
}

module.exports = { basenameOf, uniqueListeners, buildServers, formatUptime, validateUrl }
