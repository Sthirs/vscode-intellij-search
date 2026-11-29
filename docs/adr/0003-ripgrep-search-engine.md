# ADR-0003: ripgrep is the text search and file listing engine

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

Find in Files needs fast, streaming, cancellable full-text search with case, word,
regex, multiline and glob options, respecting `.gitignore`, `files.exclude` and
`search.exclude` (spec §5). Search Everywhere needs a fast list of every file under
each workspace folder, with and without ignore rules (spec §6.2, §8). VS Code's
`workspace.findTextInFiles` is a proposed API not available to published extensions,
and `workspace.findFiles` is slow on large trees and has no "ignore `.gitignore`" switch
per call.

## Decision

We will spawn ripgrep directly — `rg --json` for text search and `rg --files` for the
file index — using the binary that ships with VS Code (`@vscode/ripgrep` /
`@vscode/ripgrep-universal` under `vscode.env.appRoot`), with
`intellijSearch.ripgrepPath` and `rg` on `PATH` as overrides/fallbacks. Arguments are
built in pure code (`src/core/ripgrepArgs.ts`) and passed as an array without a shell.

## Alternatives considered

- **`workspace.findTextInFiles`** — proposed API; cannot be used in a Marketplace extension.
- **`workspace.findFiles` + reading files in Node** — much slower, no streaming JSON with
  byte offsets, reimplements ignore handling.
- **Bundling our own ripgrep binary** — per-platform VSIXs and a larger download, while
  VS Code already ships one.

## Sources / Prior art

- Spec §5, §8, §14.
- ripgrep JSON output: <https://docs.rs/grep-printer/latest/grep_printer/struct.JSON.html>.
- VS Code's own search uses ripgrep: `microsoft/vscode` `src/vs/workbench/services/search/node/ripgrepTextSearchEngine.ts`.
- `@vscode/ripgrep`: <https://github.com/microsoft/vscode-ripgrep>.

## Consequences

- Positive: VS Code-grade speed and ignore semantics; results stream; cancellation is a `kill()`.
- Negative: the bundled binary's location is an internal detail of VS Code and may move
  (an integration test checks it is found); only `file://` folders can be searched.
- Follow-ups: remote/virtual workspace support, if needed.
