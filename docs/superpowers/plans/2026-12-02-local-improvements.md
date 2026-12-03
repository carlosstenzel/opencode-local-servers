# Local Visual and Code Improvements Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve the local plugin's row accessibility, feedback, RPC inputs, and parser coverage, then rebuild it for the already-registered local OpenCode installation.

**Architecture:** Keep the existing Solid/Vite plugin structure. Extract the three pure listener parsers into a small tested module, make targeted JSX/CSS changes, and leave discovery, stop safeguards, packaging exports, and release automation untouched.

**Tech Stack:** TypeScript 5.8, Solid 1.9, Vite 7, Vitest 5, OpenCode plugin GUI API.

**Spec:** `docs/superpowers/specs/2026-12-02-local-improvements-design.md`

## Global Constraints

- Local-only phase: do not create tags, workflows, releases, version bumps, commits, or pushes.
- Preserve the existing uncommitted npm-link additions in `README.md` and `README-pt-br.md`.
- Keep `parseSs`, `parseLsof`, and `parseNetstat` importable from `src/index.ts`.
- Keep the current theme-aware visual language and the existing discovery/stop behavior.
- The local OpenCode config already contains `/media/stenzel/externo/codehamper/opencode-local-servers`; rebuild in place rather than adding a duplicate plugin entry.

## Review Focus

- `ss` output with multiple processes on one port must produce one listener per PID.
- `lsof` output must associate each `n<address>` line with the most recent PID/command.
- `netstat` output without a numeric PID must remain listable with `pid: 0` and an empty command.
- A server row must not place buttons inside another button or `role="button"` element.
- Copy/open failures must be visible even when the panel is closed.

---

### Task 1: Parser regression tests and extraction

**Files:**
- Create: `src/parsers.ts`
- Create: `tests/parsers.test.ts`
- Create: `vitest.config.ts`
- Modify: `package.json`
- Modify: `package-lock.json`
- Modify: `src/index.ts:1-81`

**Interfaces:**
- Consumes: the existing `Listener` shape `{ port: number; pid: number; command: string }` and the three parser implementations in `src/index.ts`.
- Produces: `parseSs(stdout: string): Listener[]`, `parseLsof(stdout: string): Listener[]`, `parseNetstat(stdout: string): Listener[]`, and `portOf(address: string): number | undefined` from `src/parsers.ts`; `src/index.ts` re-exports the three parsers.

- [ ] **Step 1: Install the test runner**

Run: `npm install --save-dev vitest@^5.1.2`
Expected: `package.json` and `package-lock.json` include Vitest and the install exits 0.

- [ ] **Step 2: Add the test command and Node test config**

Add to `package.json` scripts:

```json
"test": "vitest run",
"test:watch": "vitest"
```

Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
  },
})
```

- [ ] **Step 3: Write the failing parser tests**

Create `tests/parsers.test.ts` with these cases and exact assertions:

```ts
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
```

- [ ] **Step 4: Run the tests and verify they fail**

Run: `npx vitest run tests/parsers.test.ts`
Expected: FAIL because `./parsers` does not exist.

- [ ] **Step 5: Extract the parser implementation**

Create `src/parsers.ts` containing the existing `Listener` type, `portOf`, `parseSs`, `parseLsof`, and `parseNetstat` implementations from `src/index.ts`. Export all five symbols. Keep parsing behavior unchanged.

In `src/index.ts`, import `parseLsof`, `parseNetstat`, and `parseSs` from `./parsers.js`, remove the moved definitions and the now-unused `Listener` type, and add:

```ts
export { parseLsof, parseNetstat, parseSs } from "./parsers.js"
```

- [ ] **Step 6: Run parser tests and typecheck**

Run: `npx vitest run tests/parsers.test.ts && npm run typecheck`
Expected: all parser tests PASS and `tsc --noEmit` exits 0.

### Task 2: RPC cleanup, accessible rows, and visible failures

**Files:**
- Modify: `src/rpc.ts:34-92`
- Modify: `src/index.ts:145-202`
- Modify: `src/gui.tsx:16-71,89-105,129-150,189-247,332-337`
- Modify: `src/style.ts:59-76,138-147`

**Interfaces:**
- Consumes: `LocalServers` from `src/rpc.ts`; `Server` from `src/rpc.ts`; existing `ctx.toast.show` API.
- Produces: `list` RPC input `{}`; `stop` RPC input `{ pid: number; port: number }`; `servers.copy.failed` and `servers.open.failed` translation keys; `.ls-main` and `.ls-actions` CSS classes.

- [ ] **Step 1: Reduce the RPC input schemas**

In `src/rpc.ts`, change `list.input` to an empty object schema with `additionalProperties: false`. Change `stop.input` to require only `pid` and `port`, both numeric, with `additionalProperties: false`.

In `src/index.ts`, remove the unused `input` parameter and cast from the `list` handler, and change the `stop` handler to destructure only `{ pid, port }`.

- [ ] **Step 2: Update GUI RPC calls and failure feedback**

In `src/gui.tsx`, call `ctx.client.rpc(LocalServers).list({})` and `.stop({ pid: server.pid, port: server.port })`.

Add English and Portuguese translations:

```ts
"servers.copy.failed": "Could not copy URL"
"servers.open.failed": "Could not open server"
// pt
"servers.copy.failed": "Não foi possível copiar a URL"
"servers.open.failed": "Não foi possível abrir o servidor"
```

Wrap `ctx.system.copy` in `try/catch` and show an error toast titled `servers.copy.failed` on failure. In `openUrl`, show an error toast titled `servers.open.failed` for both `{ ok: false }` and thrown errors, using the returned/error message as the description; keep the successful `ctx.system.openExternal` behavior unchanged.

- [ ] **Step 3: Replace the nested-interactive row structure**

Render `Row` as a non-interactive `.ls-row` containing:

1. A native `<button type="button" class="ls-main">` with the existing `title`, click-to-open behavior, status dot, globe icon, text block, and port chip.
2. A sibling `<div class="ls-actions">` containing the existing copy, conditional stop, and open icon buttons.

Remove the row's `role`, `tabIndex`, and manual `onKeyDown`; native button keyboard behavior replaces them. Remove the old `onClick={(event) => event.stopPropagation()}` wrapper.

- [ ] **Step 4: Update row styles and the hidden-port count**

In `src/style.ts`, move the focus ring from `.ls-row:focus-visible` to `.ls-main:focus-visible`. Add `.ls-main` as a flex-growing, min-width-zero, transparent, borderless native button that inherits font/color and left-aligns content. Rename `.ls-open` to `.ls-actions` and keep the existing opacity/hover/focus-within behavior.

In the "Show all" button, use `system().length` instead of `servers().length` so the count means "hidden ports".

- [ ] **Step 5: Verify the GUI and RPC changes**

Run: `npm run typecheck && npm run build`
Expected: both commands exit 0 and `dist/gui-experimental.cjs` is generated.

### Task 3: Local package and OpenCode verification

**Files:**
- No source changes expected.

**Interfaces:**
- Consumes: the built package and the existing local plugin entry in `/home/stenzel/.config/opencode/opencode.json`.
- Produces: a verified local installation ready for owner review in OpenCode Desktop.

- [ ] **Step 1: Run the full local gate**

Run: `npm test && npm run typecheck && npm run build && npm pack --dry-run`
Expected: parser tests pass, typecheck/build exit 0, and the dry-run lists `src`, `dist/gui-experimental.cjs`, both READMEs, and `LICENSE` without publishing.

- [ ] **Step 2: Confirm the local OpenCode registration**

Run: `opencode plugin list`
Expected: `local-servers` is listed with source `/media/stenzel/externo/codehamper/opencode-local-servers`. Do not add a duplicate entry.

- [ ] **Step 3: Report the manual verification point**

Tell the owner to reload/restart OpenCode Desktop if needed, open the Local servers panel, and check: row click/keyboard open, copy/stop/open buttons, "Show all" count, and error toasts. Tags, Actions, and npm publication remain pending until that approval.