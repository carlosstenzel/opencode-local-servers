"use strict"

function portOf(address) {
  const match = /:(\d+)$/.exec(String(address == null ? "" : address).trim())
  const port = match ? Number(match[1]) : NaN
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined
}

/** `LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))` */
function parseSs(stdout) {
  const out = []
  for (const line of String(stdout == null ? "" : stdout).split("\n")) {
    const cols = line.trim().split(/\s+/)
    if (cols.length < 4) continue
    // With -H the columns are: State Recv-Q Send-Q Local Peer [Process]
    const local = /^[A-Z][A-Z-]*$/.test(cols[0]) ? cols[3] : cols[2]
    const port = local ? portOf(local) : undefined
    if (!port) continue
    const users = /users:\((.*)\)\s*$/.exec(line)?.[1] ?? ""
    const procs = [...users.matchAll(/\("([^"]*)",pid=(\d+)/g)]
    if (!procs.length) {
      out.push({ port, pid: 0, command: "" })
      continue
    }
    for (const proc of procs) out.push({ port, pid: Number(proc[2]), command: proc[1] })
  }
  return out
}

/** `lsof -F pcn`: lines `p<pid>`, `c<command>`, `n<addr>:<port>` */
function parseLsof(stdout) {
  const out = []
  let pid = 0
  let command = ""
  for (const line of String(stdout == null ? "" : stdout).split("\n")) {
    const tag = line[0]
    const value = line.slice(1)
    if (tag === "p") {
      pid = Number(value) || 0
      command = ""
    } else if (tag === "c") command = value
    else if (tag === "n") {
      const port = portOf(value)
      if (port) out.push({ port, pid, command })
    }
  }
  return out
}

/** `tcp 0 0 0.0.0.0:4321 0.0.0.0:* LISTEN 1234/node` */
function parseNetstat(stdout) {
  const out = []
  for (const line of String(stdout == null ? "" : stdout).split("\n")) {
    const cols = line.trim().split(/\s+/)
    if (!cols[0]?.startsWith("tcp") || !cols.includes("LISTEN")) continue
    const port = cols[3] ? portOf(cols[3]) : undefined
    if (!port) continue
    const proc = /^(\d+)\/(.*)$/.exec(cols[cols.length - 1] ?? "")
    out.push({ port, pid: proc ? Number(proc[1]) : 0, command: proc ? proc[2] : "" })
  }
  return out
}

/** `ps -o etimes= -p <pid>` (seconds) or `ps -o etime= -p <pid>` (`[[dd-]hh:]mm:ss`) */
function parseElapsed(stdout) {
  const text = String(stdout == null ? "" : stdout).trim()
  if (!text) return null
  if (/^\d+$/.test(text)) {
    const seconds = Number(text)
    return Number.isSafeInteger(seconds) ? seconds : null
  }
  const match = /^(\d+-)?(?:(\d+):)?(\d+):(\d+)$/.exec(text)
  if (!match) return null
  if (match[1] != null && match[2] == null) return null
  const days = Number((match[1] || "0").replace(/-$/, ""))
  const hours = Number(match[2] || 0)
  const minutes = Number(match[3])
  const seconds = Number(match[4])
  if (minutes > 59 || seconds > 59) return null
  if (match[1] != null && hours > 23) return null
  const total = days * 86400 + hours * 3600 + minutes * 60 + seconds
  return Number.isSafeInteger(total) ? total : null
}

module.exports = { portOf, parseSs, parseLsof, parseNetstat, parseElapsed }
