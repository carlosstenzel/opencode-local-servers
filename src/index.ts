import { execFile } from "node:child_process"
import { realpath } from "node:fs/promises"
import { homedir } from "node:os"
import { basename } from "node:path"
import { promisify } from "node:util"
import { Plugin } from "@opencode/plugin"
import { LocalServers, type OpenResult, type Server } from "./rpc.js"

const exec = promisify(execFile)

type Listener = { port: number; pid: number; command: string }

async function run(command: string, args: string[], signal?: AbortSignal) {
  const { stdout } = await exec(command, args, {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 5000,
    signal,
  })
  return stdout
}

function portOf(address: string) {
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

async function listeners(signal?: AbortSignal): Promise<Listener[]> {
  const attempts: [string, string[], (stdout: string) => Listener[]][] = [
    ["ss", ["-H", "-ltnp"], parseSs],
    ["lsof", ["-nP", "-iTCP", "-sTCP:LISTEN", "-F", "pcn"], parseLsof],
    ["netstat", ["-ltnp"], parseNetstat],
  ]
  for (const [command, args, parse] of attempts) {
    if (signal?.aborted) return []
    try {
      return parse(await run(command, args, signal))
    } catch {
      // tool missing or failed: try the next one
    }
  }
  return []
}

async function cwdOf(pid: number) {
  if (!pid) return ""
  try {
    return await realpath(`/proc/${pid}/cwd`)
  } catch {
    return ""
  }
}

async function list(signal?: AbortSignal): Promise<Server[]> {
  const seen = new Set<string>()
  const unique: Listener[] = []
  for (const item of await listeners(signal)) {
    const id = `${item.port}:${item.pid}`
    if (seen.has(id)) continue
    seen.add(id)
    unique.push(item)
  }

  const cwds = new Map<number, Promise<string>>()
  const servers = await Promise.all(
    unique.map(async (item): Promise<Server> => {
      if (!cwds.has(item.pid)) cwds.set(item.pid, cwdOf(item.pid))
      const directory = await cwds.get(item.pid)!
      const resolved = directory !== "" && directory !== "/"
      const meaningful = resolved && directory !== homedir()
      const name = (meaningful && basename(directory)) || item.command || `:${item.port}`
      return {
        id: `${item.port}:${item.pid}`,
        name,
        port: item.port,
        url: `http://localhost:${item.port}`,
        pid: item.pid,
        command: item.command,
        directory,
        kind: resolved && item.port >= 3000 && item.port <= 9999 ? "dev" : "system",
      }
    }),
  )

  return servers.sort((a, b) =>
    a.kind === b.kind ? a.port - b.port || a.pid - b.pid : a.kind === "dev" ? -1 : 1,
  )
}

export default Plugin.define({
  id: "local-servers",
  async setup(ctx) {
    await ctx.rpc.register(LocalServers, {
      list: async (input, context) => {
        void (input as { directory: string })
        try {
          return await list(context.signal)
        } catch {
          return [] as Server[]
        }
      },

      open: async (input) => {
        try {
          const { url } = input as { url: string }
          const parsed = new URL(url)
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return { ok: false, text: `unsupported protocol: ${parsed.protocol}` } satisfies OpenResult
          }
          return { ok: true, text: parsed.toString() } satisfies OpenResult
        } catch (error) {
          return {
            ok: false,
            text: error instanceof Error ? error.message : String(error),
          } satisfies OpenResult
        }
      },

      stop: async (input, context) => {
        const { pid, port } = input as { directory: string; pid: number; port: number }
        if (!Number.isInteger(pid) || pid <= 1 || pid === process.pid) {
          return { ok: false, text: "PID inválido" } satisfies OpenResult
        }
        // Only stop a process that is still listening on the exact port we listed.
        const current = await list(context.signal)
        const match = current.find((server) => server.pid === pid && server.port === port)
        if (!match || match.kind !== "dev") {
          return { ok: false, text: "Servidor não encontrado na lista atual" } satisfies OpenResult
        }
        try {
          process.kill(pid, "SIGTERM")
          await new Promise((resolve) => setTimeout(resolve, 300))
          const after = await list(context.signal)
          if (after.some((server) => server.pid === pid && server.port === port)) {
            return { ok: true, text: `SIGTERM enviado ao processo ${pid}; ainda aguardando saída` } satisfies OpenResult
          }
          return { ok: true, text: `Servidor :${port} encerrado` } satisfies OpenResult
        } catch (error) {
          return {
            ok: false,
            text: error instanceof Error ? error.message : String(error),
          } satisfies OpenResult
        }
      },
    })
  },
})
