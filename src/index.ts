import { execFile } from "node:child_process"
import { realpath } from "node:fs/promises"
import { homedir } from "node:os"
import { basename } from "node:path"
import { promisify } from "node:util"
import { Plugin } from "@opencode/plugin"
import { LocalServers, type OpenResult, type Server } from "./rpc.js"
import { parseLsof, parseNetstat, parseSs, type Listener } from "./parsers.js"

const exec = promisify(execFile)

export { parseLsof, parseNetstat, parseSs } from "./parsers.js"

async function run(command: string, args: string[], signal?: AbortSignal) {
  const { stdout } = await exec(command, args, {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 5000,
    signal,
  })
  return stdout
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
