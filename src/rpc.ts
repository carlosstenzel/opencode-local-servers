import { Rpc } from "@opencode/plugin/rpc"

export type ServerKind = "dev" | "system"

export type Server = {
  id: string
  name: string
  port: number
  url: string
  pid: number
  command: string
  directory: string
  kind: ServerKind
}

export type OpenResult = { ok: boolean; text: string }

const serverOutput = {
  type: "object",
  properties: {
    id: { type: "string" },
    name: { type: "string" },
    port: { type: "number" },
    url: { type: "string" },
    pid: { type: "number" },
    command: { type: "string" },
    directory: { type: "string" },
    kind: { type: "string", enum: ["dev", "system"] },
  },
  required: ["id", "name", "port", "url", "pid", "command", "directory", "kind"],
  additionalProperties: false,
} as const

export const LocalServers = Rpc.define({
  id: "local-servers",
  methods: {
    list: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
        },
        required: ["directory"],
        additionalProperties: false,
      },
      output: {
        type: "array",
        items: serverOutput,
      },
    },
    open: {
      input: {
        type: "object",
        properties: {
          url: { type: "string" },
        },
        required: ["url"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          text: { type: "string" },
        },
        required: ["ok", "text"],
        additionalProperties: false,
      },
    },
    stop: {
      input: {
        type: "object",
        properties: {
          directory: { type: "string" },
          pid: { type: "number" },
          port: { type: "number" },
        },
        required: ["directory", "pid", "port"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          ok: { type: "boolean" },
          text: { type: "string" },
        },
        required: ["ok", "text"],
        additionalProperties: false,
      },
    },
  },
  events: {},
})
