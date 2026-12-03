# Local Visual and Code Improvements — Design

## Intent

Improve the plugin's panel and code quality while keeping the work local, then install it into the local OpenCode so the owner can evaluate it before any release automation.

## Goals

- Correct the "Show all" count so it reflects only hidden system/other ports.
- Remove nested interactive controls from server rows while preserving click-to-open and keyboard access.
- Surface copy/open failures as toasts, including when the action starts outside the panel.
- Add focused regression tests for the `ss`, `lsof`, and `netstat` parsers.
- Remove the unused `directory` field from the internal RPC inputs without changing server discovery behavior.
- Build and install the working tree into the local OpenCode for manual analysis.

## Non-goals

- No Git tags, GitHub releases, GitHub Actions, changelog automation, or npm publishing in this phase.
- No version bump and no push.
- No change to the discovery order, dev-port heuristic, stop safeguards, or public package exports.
- No broad visual redesign; the existing theme-aware, compact appearance remains.

## Constraints

- Preserve the owner's uncommitted npm-link additions in `README.md` and `README-pt-br.md`.
- Keep the existing Solid/Vite structure and TypeScript strictness.
- Keep parser functions available from `src/index.ts` for compatibility.
- Use the local OpenCode CLI (`opencode plugin add`) or its global configuration for installation; do not publish a temporary package.

## Approaches considered

1. **Small, targeted refactor plus parser tests (chosen).** Extract parsers into a focused module, improve row semantics and feedback, and verify with tests/typecheck/build. Lowest risk and easy to review.
2. **Full panel component split.** Could make the GUI easier to extend, but creates a larger diff before the owner has validated the visual direction.
3. **Visual-only patch.** Faster, but leaves parser behavior unprotected and keeps the nested-interactive accessibility issue.

## Implementation shape

- `src/parsers.ts` owns listener parsing and exports `Listener`, `portOf`, `parseSs`, `parseLsof`, and `parseNetstat`.
- `src/index.ts` imports and re-exports the parser API; discovery and RPC behavior stay in place.
- `src/rpc.ts` accepts empty input for `list` and only `{ pid, port }` for `stop`.
- `src/gui.tsx` calls the reduced RPC inputs, renders each row as a non-interactive container with a native open button plus sibling action buttons, uses the system-port count for "Show all", and reports copy/open failures through toasts.
- `src/style.ts` styles the native row button without changing the visual language.
- `tests/parsers.test.ts` covers normal and malformed output for all three platform tools without shipping tests in the npm package.
- `vitest.config.ts` and `package.json` provide a Node-environment test command.

## Verification

- `npm test`
- `npm run typecheck`
- `npm run build`
- `npm pack --dry-run`
- Install the local package into OpenCode and confirm it appears in `opencode plugin list`; then the owner validates the panel in OpenCode Desktop.

## Remaining owner decisions

- Whether the visual result is approved.
- Whether to proceed later with tags, GitHub Actions, and npm automation.