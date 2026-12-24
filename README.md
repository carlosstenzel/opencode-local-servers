# @carlosstenzel/opencode-local-servers

[English](README.md) · [Português (Brasil)](README-pt-br.md)

[npm](https://www.npmjs.com/package/@carlosstenzel/opencode-local-servers)

A GUI plugin for **OpenCode Desktop** (the Rust desktop app) that adds a **Local servers** panel to the side region: it lists development servers running on the machine (port, project, process) and opens each one in the browser with a click.

The GUI part targets the current desktop plugin API (`plugin.toml` + CommonJS `init.js` modules, contract `1.21`). It is not the old Electron/SolidJS `@opencode/plugin/gui` bundle.

## Features

- Compact side panel: title, dev-server count pill and refresh button; a status dot, globe icon, project name (process working directory), port chip and a meta line with the command, PID and **process uptime** (how long the server has been running), plus three actions: copy URL, stop and open.
- Clicking a row (or the open button) opens `http://localhost:<port>` in the default browser. The copy button uses the app clipboard.
- **Stop** button (only for dev servers with a known PID): asks for confirmation and sends `SIGTERM` to the process. The server is only stopped if it is still listening on exactly the same port as the listed PID.
- Automatic refresh every **8 seconds**, controlled by the **Auto refresh** switch. It pauses while the window is hidden and reloads once when you return; the **Refresh** button remains available for manual use.
- Online dev servers are marked only by a **green dot** on the row; the rest of the row stays neutral, and system ports are dimmed.
- By default it shows only **dev** servers (port 3000–9999 with a resolved process directory); **Show all** includes the other listening ports.
- Loading, empty and error states, plus toasts for copy and stop.
- Entry in the side panel's `+` menu, a button in the panel tab strip and a `Servers: N` row in the session location menu.
- Pill above the composer with dev servers: each server row opens its URL, and an **Open servers panel** row opens the panel.
- Palette commands: `Local servers: open panel`, `Local servers: refresh` and `Local servers: stop a server` (choose from a list).
- Semantic theme tokens only (`bg-base`, `surface-hover`, `status-success`, `text-weak`, etc.); light/dark and RTL are handled by the host.
- English and Brazilian Portuguese locales (`gui/locales/en.json`, `gui/locales/pt.json`).

## Preview

Illustrative image with fictional names, ports and commands (no real data):

![Local servers side panel](docs/images/local-servers-panel.png)

## Requirements

- OpenCode Desktop with GUI plugin API contract `1.21` (or a newer `1.x` host).
- Linux with `ss` (iproute2), or `lsof`/`netstat` available on PATH, plus `readlink`, `ps`, `printenv` and `kill`.

The plugin requests the `process` capability because it uses the host's `Process` service to run the fixed discovery and control commands (`ss`, `lsof`, `netstat`, `readlink`, `ps`, `printenv`, `kill`). It never runs commands from a shell and never passes UI input as arguments. The desktop app asks for confirmation the first time it runs the plugin and lists the requested capability.

## Installation

Install the package:

```sh
opencode plugin add @carlosstenzel/opencode-local-servers
```

Or install directly from GitHub:

```sh
opencode plugin add github:carlosstenzel/opencode-local-servers
```

The package exposes its GUI plugin folder as `./gui-experimental` → `gui/plugin.toml`; the desktop app loads `gui/init.js`, `gui/process.js`, `gui/servers.js`, `gui/parsers.js`, `gui/locales/` and `gui/icons/` directly. There is nothing to compile or bundle.

For local development, launch the desktop app with the plugin folder:

```sh
opencode-desktop --plugin-dir ./gui
```

You can also copy the `gui/` folder to `<data>/plugins/local-servers/` (Linux follows XDG; `~/Library/Application Support/rune-opencode` on macOS; `%APPDATA%\rune-opencode` on Windows). On first run, accept the **Enable plugin "Local Servers"?** trust prompt. `opencode-desktop --plugin-index` lists loaded plugins and their contributions.

The server entry (`src/index.ts`) is intentionally minimal: the GUI window half uses the `Process` service directly and needs no server-side RPC counterpart.

## How ports are detected

In the plugin GUI window half, through `Process.RunAsync`, in this order:

1. `ss -H -ltnp`
2. `lsof -nP -iTCP -sTCP:LISTEN -F pcn`
3. `netstat -ltnp`

For each PID it runs `readlink -f /proc/<pid>/cwd` to find the project folder, `ps -o etimes= -p <pid>` (with `ps -o etime=` as fallback) for the uptime, and reads `HOME` (or `USERPROFILE`) with `printenv`. If none of the listener tools is available the list is empty (no error).

The plugin never runs arbitrary commands from the GUI. It only opens validated `http(s)` URLs and, when you confirm **Stop**, runs `kill -TERM <pid>` for the PID that is still listening on the displayed port as a dev server — never to a system PID, to OpenCode itself, or to a process no longer associated with the current list. After a 300 ms wait it re-lists and reports whether the server stopped or is still listening.

> Processes owned by other users (e.g. root) may appear without PID/name because `ss`/`lsof` do not show that data without privileges. On macOS there is no `/proc`, so items appear by command name as "other ports" and cannot be stopped from the panel.

## Development

```sh
npm install
npm test
npm run typecheck
npm pack --dry-run
```

There is no GUI build step: the desktop app loads the CommonJS source in `gui/` directly. Use `opencode-desktop --plugin-dir ./gui` (or `--plugin-hot` in a development build) to try changes. The plugin source is type-checked with `tsc --noEmit -p gui/tsconfig.json` against the contract declarations from `@opencode/plugin`.

## Publishing

Releases are tag-driven; do not run `npm publish` manually. See [RELEASING.md](RELEASING.md) for the full release process.

1. Choose a stable version greater than the current npm `latest`.
2. In a PR, run `npm version X.Y.Z --no-git-tag-version`, which updates `package.json` and `package-lock.json`; keep `gui/plugin.toml`'s `version` in sync. Merge only after CI passes.
3. Create and push tag `vX.Y.Z` for the merged commit.
4. The release workflow validates the tag with `scripts/verify-release-version.mjs`, repeats all checks, publishes through OIDC, and creates the GitHub Release.
5. Verify the npm version/provenance and release notes.

### One-time npm Trusted Publisher setup

Configure the package's Trusted Publisher with these exact fields:

- Owner: `carlosstenzel`
- Repository: `opencode-local-servers`
- Workflow: `release.yml`
- Environment: none (leave empty)
- Allowed action: `npm publish`

No long-lived npm token is used. npm versions are immutable: a failed version must not be reused with different source. Complete the first publish within 2 days of registering the trusted publisher — npm expires a configuration that has not completed one.

`prepack` runs `typecheck` and `test` before packaging.

## License

MIT — see `LICENSE`.
