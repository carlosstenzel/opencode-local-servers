import { describe, expect, it } from "vitest"
import { parseLsof, parseNetstat, parseSs } from "../src/parsers"

describe("parseSs", () => {
  it("parses a listener and its process", () => {
    expect(parseSs('LISTEN 0 511 0.0.0.0:4321 0.0.0.0:* users:(("node",pid=1234,fd=18))')).toEqual([
      { port: 4321, pid: 1234, command: "node" },
    ])
  })

  it("parses every process sharing a port", () => {
    expect(
      parseSs('LISTEN 0 511 [::]:3000 [::]:* users:(("node",pid=42,fd=20),("worker",pid=43,fd=21))'),
    ).toEqual([
      { port: 3000, pid: 42, command: "node" },
      { port: 3000, pid: 43, command: "worker" },
    ])
  })

  it("keeps a listener without process information", () => {
    expect(parseSs("LISTEN 0 511 127.0.0.1:5432 0.0.0.0:*")).toEqual([
      { port: 5432, pid: 0, command: "" },
    ])
  })

  it("ignores malformed and non-listener lines", () => {
    expect(parseSs("garbage\n\nLISTEN 0 511\n")).toEqual([])
  })
})

describe("parseLsof", () => {
  it("associates addresses with the latest pid and command", () => {
    expect(parseLsof("p1234\ncnode\nn*:3000\np5678\ncpostgres\nn127.0.0.1:5432\n")).toEqual([
      { port: 3000, pid: 1234, command: "node" },
      { port: 5432, pid: 5678, command: "postgres" },
    ])
  })

  it("ignores malformed addresses", () => {
    expect(parseLsof("p1234\ncnode\nnnot-an-address\n")).toEqual([])
  })
})

describe("parseNetstat", () => {
  it("parses tcp4 and tcp6 listeners", () => {
    expect(
      parseNetstat(
        "tcp 0 0 0.0.0.0:4321 0.0.0.0:* LISTEN 1234/node\n" +
          "tcp6 0 0 :::3000 :::* LISTEN 42/node\n",
      ),
    ).toEqual([
      { port: 4321, pid: 1234, command: "node" },
      { port: 3000, pid: 42, command: "node" },
    ])
  })

  it("keeps listeners without a numeric pid", () => {
    expect(parseNetstat("tcp 0 0 0.0.0.0:8080 0.0.0.0:* LISTEN -\n")).toEqual([
      { port: 8080, pid: 0, command: "" },
    ])
  })

  it("ignores udp and non-LISTEN rows", () => {
    expect(
      parseNetstat(
        "udp 0 0 0.0.0.0:53 0.0.0.0:* 10/dnsmasq\n" +
          "tcp 0 0 0.0.0.0:22 0.0.0.0:* ESTABLISHED 11/sshd\n",
      ),
    ).toEqual([])
  })
})