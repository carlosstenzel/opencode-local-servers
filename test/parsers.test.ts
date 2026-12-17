import { test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

const require = createRequire(import.meta.url)
const { portOf, parseLsof, parseNetstat, parseSs } = require("../gui/parsers.js")
const { basenameOf, buildServers, uniqueListeners, validateUrl } = require("../gui/servers.js")

test("portOf extracts valid TCP ports from addresses", () => {
  assert.equal(portOf("0.0.0.0:4321"), 4321)
  assert.equal(portOf("[::]:3000"), 3000)
  assert.equal(portOf("127.0.0.1:0"), undefined)
  assert.equal(portOf("127.0.0.1:70000"), undefined)
  assert.equal(portOf("not-an-address"), undefined)
})

test("parseSs parses a listener and its process", () => {
  assert.deepEqual(
    parseSs('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))'),
    [{ port: 4321, pid: 1234, command: "node" }],
  )
})

test("parseSs parses every process sharing a port", () => {
  assert.deepEqual(
    parseSs('LISTEN 0 511 [::]:3000 [::]:* users:(("node",pid=42,fd=20),("worker",pid=43,fd=21))'),
    [
      { port: 3000, pid: 42, command: "node" },
      { port: 3000, pid: 43, command: "worker" },
    ],
  )
})

test("parseSs keeps a listener without process information", () => {
  assert.deepEqual(parseSs("LISTEN 0 511 127.0.0.1:5432 0.0.0.0:*"), [{ port: 5432, pid: 0, command: "" }])
})

test("parseSs ignores malformed and non-listener lines", () => {
  assert.deepEqual(parseSs("garbage\n\nLISTEN 0 511\n"), [])
})

test("parseLsof associates addresses with the latest pid and command", () => {
  assert.deepEqual(parseLsof("p1234\ncnode\nn*:3000\np5678\ncpostgres\nn127.0.0.1:5432\n"), [
    { port: 3000, pid: 1234, command: "node" },
    { port: 5432, pid: 5678, command: "postgres" },
  ])
})

test("parseLsof ignores malformed addresses", () => {
  assert.deepEqual(parseLsof("p1234\ncnode\nnnot-an-address\n"), [])
})

test("parseNetstat parses tcp4 and tcp6 listeners", () => {
  assert.deepEqual(
    parseNetstat(
      "tcp 0 0 0.0.0.0:4321 0.0.0.0:* LISTEN 1234/node\n" + "tcp6 0 0 :::3000 :::* LISTEN 42/node\n",
    ),
    [
      { port: 4321, pid: 1234, command: "node" },
      { port: 3000, pid: 42, command: "node" },
    ],
  )
})

test("parseNetstat keeps listeners without a numeric pid", () => {
  assert.deepEqual(parseNetstat("tcp 0 0 0.0.0.0:8080 0.0.0.0:* LISTEN -\n"), [
    { port: 8080, pid: 0, command: "" },
  ])
})

test("parseNetstat ignores udp and non-LISTEN rows", () => {
  assert.deepEqual(
    parseNetstat(
      "udp 0 0 0.0.0.0:53 0.0.0.0:* 10/dnsmasq\n" + "tcp 0 0 0.0.0.0:22 0.0.0.0:* ESTABLISHED 11/sshd\n",
    ),
    [],
  )
})

test("uniqueListeners keeps the first listener for each port and pid", () => {
  assert.deepEqual(
    uniqueListeners([
      { port: 3000, pid: 42, command: "node" },
      { port: 3000, pid: 42, command: "node" },
      { port: 3000, pid: 43, command: "worker" },
    ]),
    [
      { port: 3000, pid: 42, command: "node" },
      { port: 3000, pid: 43, command: "worker" },
    ],
  )
})

test("basenameOf returns the last path segment", () => {
  assert.equal(basenameOf("/home/dev/projects/app/"), "app")
  assert.equal(basenameOf("/"), "")
  assert.equal(basenameOf("C:\\work\\app"), "app")
})

test("buildServers classifies dev servers, uses project names and sorts dev first", () => {
  const servers = buildServers(
    [
      { port: 5432, pid: 77, command: "postgres" },
      { port: 4321, pid: 1234, command: "node" },
      { port: 4000, pid: 88, command: "bun" },
    ],
    new Map([
      [77, "/"],
      [1234, "/home/dev/projects/app"],
      [88, "/home/dev"],
    ]),
    "/home/dev",
  )

  assert.deepEqual(
    servers.map((server: { id: string; name: string; kind: string; url: string }) => ({
      id: server.id,
      name: server.name,
      kind: server.kind,
      url: server.url,
    })),
    [
      { id: "4000:88", name: "bun", kind: "dev", url: "http://localhost:4000" },
      { id: "4321:1234", name: "app", kind: "dev", url: "http://localhost:4321" },
      { id: "5432:77", name: "postgres", kind: "system", url: "http://localhost:5432" },
    ],
  )
})

test("buildServers handles a missing cwd as a system port named after the command", () => {
  const [server] = buildServers([{ port: 8080, pid: 12, command: "nginx" }], new Map(), "/home/dev")
  assert.equal(server.kind, "system")
  assert.equal(server.name, "nginx")
  assert.equal(server.directory, "")
})

test("validateUrl allows only http and https URLs without whitespace", () => {
  assert.deepEqual(validateUrl("http://localhost:3000"), { ok: true, text: "http://localhost:3000" })
  assert.deepEqual(validateUrl("https://example.com/app"), { ok: true, text: "https://example.com/app" })

  assert.equal(validateUrl("javascript:alert(1)").ok, false)
  assert.equal(validateUrl("file:///etc/passwd").ok, false)
  assert.equal(validateUrl("http://localhost:3000 bad").ok, false)
  assert.equal(validateUrl("").ok, false)
  assert.match(String(validateUrl("ftp://example.com").text), /unsupported protocol/)
})
