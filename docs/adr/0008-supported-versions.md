# ADR-0008: Support only the newest VS Code

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

The extension depends on internal details of VS Code (bundled ripgrep location,
ADR-0003) and on recent APIs (tab groups, webview behaviour). Supporting old versions
means testing against several VS Code builds and avoiding newer APIs. `vsce` refuses
to package when `@types/vscode` is newer than `engines.vscode`. The extension host's
Node version changes with VS Code.

## Decision

We will support only the newest stable VS Code: `engines.vscode` and `@types/vscode`
are always equal and bumped together by Renovate in one manually approved PR.
Node (`.nvmrc`, CI, `@types/node`, esbuild `target`) follows the Node major inside
VS Code and is changed by hand when VS Code changes it.

## Alternatives considered

- **Support the last N VS Code versions** — needs a test matrix and API shims; little
  value for an extension installed by developers who update VS Code.
- **Keep `engines.vscode` low and `@types/vscode` high** — `vsce` rejects it, and it
  lets code use APIs the declared minimum lacks.

## Sources / Prior art

- Spec §16, §18.
- VS Code extension manifest, `engines`: <https://code.visualstudio.com/api/references/extension-manifest>.
- VS Code release notes (Node/Electron versions): <https://code.visualstudio.com/updates>.

## Consequences

- Positive: one target to test; new APIs can be used as soon as they ship.
- Negative: users on older VS Code cannot install new releases.
- Follow-ups: none.
