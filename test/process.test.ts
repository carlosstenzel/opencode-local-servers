import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { createProcessBackend } = require("../gui/process.js")

type Spec = { program: string; args: string[]; timeout?: number }
type Output = { ok: boolean; code?: number; stdout: string; stderr: string; error?: string; timedOut: boolean }

function ok(stdout: string): Output {
  return { ok: true, code: 0, stdout, stderr: "", timedOut: false }
}

function failed(error: string): Output {
  return { ok: false, stdout: "", stderr: "", error, timedOut: false }
}

function fakeProcess(handler: (spec: Spec) => Output | undefined) {
  const calls: Spec[] = []
  return {
    calls,
    Process: {
      async RunAsync(spec: Spec) {
        calls.push(spec)
        return handler(spec) ?? failed("ENOENT")
      },
    },
  }
}

const HOME_OUTPUT = ok("/home/dev\n")

function standardHandler(extra: (spec: Spec) => Output | undefined) {
  return (spec: Spec) => {
    const custom = extra(spec)
    if (custom) return custom
    if (spec.program === "printenv" && spec.args[0] === "HOME") return HOME_OUTPUT
    if (spec.program === "readlink") return ok("/home/dev/projects/app\n")
    if (spec.program === "ps") return ok("3661\n")
    if (spec.program === "kill") return ok("")
    return undefined
  }
}

test("list probes ss first and resolves project directories", async () => {
  const { Process, calls } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        return ok('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n')
      }
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})
  const servers = await backend.list()

  assert.deepEqual(servers, [
    {
      id: "4321:1234",
      name: "app",
      port: 4321,
      url: "http://localhost:4321",
      pid: 1234,
      command: "node",
      directory: "/home/dev/projects/app",
      uptimeSeconds: 3661,
      kind: "dev",
    },
  ])
  assert.equal(calls[0].program, "ss")
  assert.deepEqual(calls[0].args, ["-H", "-ltnp"])
  assert.equal(calls[0].timeout, 5)
  assert.ok(calls.some((call) => call.program === "readlink" && call.args[1] === "/proc/1234/cwd"))
  assert.ok(
    calls.some(
      (call) =>
        call.program === "ps" &&
        call.args[0] === "-o" &&
        call.args[1] === "etimes=" &&
        call.args[3] === "1234",
    ),
  )
  assert.equal(calls.some((call) => call.program === "lsof" || call.program === "netstat"), false)
})

test("list falls back to ps etime when etimes is unsupported", async () => {
  const { Process, calls } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        return ok('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n')
      }
      if (spec.program === "ps" && spec.args[1] === "etimes=") return failed("unsupported")
      if (spec.program === "ps" && spec.args[1] === "etime=") return ok("01:02:03\n")
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})
  const [server] = await backend.list()

  assert.equal(server.uptimeSeconds, 3723)
  const psCall = calls.find((call) => call.program === "ps")
  assert.deepEqual(psCall?.args, ["-o", "etimes=", "-p", "1234"])
})

test("list falls back to ps etime when etimes output is empty", async () => {
  const { Process } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        return ok('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n')
      }
      if (spec.program === "ps" && spec.args[1] === "etimes=") return ok("\n")
      if (spec.program === "ps" && spec.args[1] === "etime=") return ok("00:30\n")
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})
  const [server] = await backend.list()

  assert.equal(server.uptimeSeconds, 30)
})

test("list leaves uptime unknown when ps fails", async () => {
  const { Process } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        return ok('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n')
      }
      if (spec.program === "ps") return failed("missing")
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})
  const [server] = await backend.list()

  assert.equal(server.uptimeSeconds, null)
})

test("list falls back from ss to lsof and classifies out-of-range ports as system", async () => {
  const { Process } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") return failed("not found")
      if (spec.program === "lsof") return ok("p1234\ncpostgres\nn127.0.0.1:80\n")
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})
  const servers = await backend.list()

  assert.equal(servers.length, 1)
  assert.equal(servers[0].port, 80)
  assert.equal(servers[0].kind, "system")
  assert.equal(servers[0].name, "app")
})

test("list falls back to netstat and tolerates every probe failing", async () => {
  const netstat = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss" || spec.program === "lsof") return failed("missing")
      if (spec.program === "netstat") return ok("tcp 0 0 0.0.0.0:3000 0.0.0.0:* LISTEN 42/node\n")
      return undefined
    }),
  )
  const withNetstat = createProcessBackend(netstat.Process, async () => {})
  const servers = await withNetstat.list()
  assert.equal(servers.length, 1)
  assert.equal(servers[0].id, "3000:42")

  const none = fakeProcess(() => undefined)
  const empty = createProcessBackend(none.Process, async () => {})
  assert.deepEqual(await empty.list(), [])
  assert.deepEqual(
    none.calls.slice(0, 3).map((call) => call.program),
    ["ss", "lsof", "netstat"],
  )
})

test("stop rejects invalid pids without running a process", async () => {
  const { Process, calls } = fakeProcess(() => undefined)
  const backend = createProcessBackend(Process, async () => {})

  assert.deepEqual(await backend.stop(1, 3000), { ok: false, code: "invalid" })
  assert.deepEqual(await backend.stop(0, 3000), { ok: false, code: "invalid" })
  assert.deepEqual(await backend.stop(1.5, 3000), { ok: false, code: "invalid" })
  assert.equal(calls.length, 0)
})

test("stop refuses a listener that is not a dev server", async () => {
  const { Process, calls } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        return ok('LISTEN 0 511 0.0.0.0:5432 0.0.0.0:* users:(("postgres",pid=77,fd=18))\n')
      }
      if (spec.program === "readlink" && spec.args[1] === "/proc/77/cwd") return ok("/\n")
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})

  assert.deepEqual(await backend.stop(77, 5432), { ok: false, code: "notFound" })
  assert.equal(calls.some((call) => call.program === "kill"), false)
})

test("stop sends SIGTERM and reports when the port is gone", async () => {
  let listings = 0
  const { Process, calls } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        listings += 1
        if (listings === 1) {
          return ok('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n')
        }
        return ok("")
      }
      return undefined
    }),
  )
  const waits: number[] = []
  const backend = createProcessBackend(Process, async (seconds: number) => {
    waits.push(seconds)
  })

  assert.deepEqual(await backend.stop(1234, 4321), { ok: true, code: "ended", pid: 1234, port: 4321 })
  assert.deepEqual(waits, [0.3])
  const kill = calls.find((call) => call.program === "kill")
  assert.deepEqual(kill, { program: "kill", args: ["-TERM", "1234"], timeout: 5 })
})

test("stop reports when the process is still listening after SIGTERM", async () => {
  const line = 'LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n'
  const { Process } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") return ok(line)
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})

  assert.deepEqual(await backend.stop(1234, 4321), { ok: true, code: "still", pid: 1234, port: 4321 })
})

test("stop returns the failure when kill cannot run", async () => {
  const { Process } = fakeProcess(
    standardHandler((spec) => {
      if (spec.program === "ss") {
        return ok('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))\n')
      }
      if (spec.program === "kill") return failed("not permitted")
      return undefined
    }),
  )
  const backend = createProcessBackend(Process, async () => {})

  assert.deepEqual(await backend.stop(1234, 4321), { ok: false, code: "failed", error: "not permitted" })
})
