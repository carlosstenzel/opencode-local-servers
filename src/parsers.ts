export type Listener = { port: number; pid: number; command: string }

export function portOf(address: string): number | undefined {
  const match = /:(\d+)$/.exec(address.trim())
  const port = match ? Number(match[1]) : NaN
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : undefined
}

/** `LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))` */
export function parseSs(stdout: string): Listener[] {
  const out: Listener[] = []
  for (const line of stdout.split("\n")) {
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
export function parseLsof(stdout: string): Listener[] {
  const out: Listener[] = []
  let pid = 0
  let command = ""
  for (const line of stdout.split("\n")) {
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
export function parseNetstat(stdout: string): Listener[] {
  const out: Listener[] = []
  for (const line of stdout.split("\n")) {
    const cols = line.trim().split(/\s+/)
    if (!cols[0]?.startsWith("tcp") || !cols.includes("LISTEN")) continue
    const port = cols[3] ? portOf(cols[3]) : undefined
    if (!port) continue
    const proc = /^(\d+)\/(.*)$/.exec(cols[cols.length - 1] ?? "")
    out.push({ port, pid: proc ? Number(proc[1]) : 0, command: proc ? proc[2] : "" })
  }
  return out
}