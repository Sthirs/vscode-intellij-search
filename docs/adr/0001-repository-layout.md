# ADR-0001: Repository layout, layering and tooling

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

The extension has host code that talks to VS Code, ripgrep and the file system, and
two webview UIs that run in a browser sandbox (spec §2). Most of the hard logic —
fuzzy matching, ranking, ripgrep argument building and JSON parsing, file masks — does
not need VS Code at all. Tests that need VS Code are slow (they launch an editor), so
logic should be testable without it. Contributors and coding agents need one obvious
place for each kind of code.

## Decision

We will keep one repository and one npm package, layered as:

- `src/core/` — pure logic, **no `vscode` import**;
- `src/shared/` — host ↔ webview protocol and helpers used by both sides;
- `src/services/` — wrappers for the VS Code API, file system and child processes;
- `src/webview/` — webview panel hosts;
- `webview-ui/` — the Preact apps, importing only `src/shared/` from `src/`;
- `test/{unit,ui,integration}/` — one folder per test level;
- `docs/` — specification, development guide and ADRs.

esbuild (`esbuild.mjs`) bundles the host and the webviews. npm scripts in
`package.json` are the single command entry point. Node is pinned in `.nvmrc`.

## Alternatives considered

- **npm workspaces with separate host and webview packages** — more configuration and
  two `package.json` files for a small codebase; the webviews share types with the host.
- **webpack** (the `yo code` default) — slower and more configuration than esbuild for
  the same output.
- **`tsc` only, no bundler** — would ship `node_modules` in the VSIX and cannot bundle
  the webview apps and their CSS.

## Sources / Prior art

- Spec §2, §16.
- VS Code *Bundling Extensions*: <https://code.visualstudio.com/api/working-with-extensions/bundling-extension>.
- esbuild: <https://esbuild.github.io/>.

## Consequences

- Positive: most logic is unit-tested in milliseconds; layering rules are easy to check
  in review (`grep "from 'vscode'" src/core`).
- Negative: a few thin wrappers exist only to keep `vscode` out of `src/core`.
- Follow-ups: an automated import-boundary lint rule, if violations appear.
