# ADR-0004: Preact webviews with a typed message protocol

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

The popups (ADR-0002) are interactive UIs with lists of up to thousands of rows,
debounced input and keyboard navigation. They talk to the host only through
`postMessage`, which is untyped by default. Popup startup time matters: the UI must be
usable the moment the shortcut is pressed.

## Decision

We will build the webview apps with **Preact** (JSX via esbuild, automatic runtime)
and define every host ↔ webview message as a discriminated union in
`src/shared/protocol.ts`, imported by both sides. Requests that can be superseded
(`search`, `preview`) carry a `requestId` that the host echoes and the webview checks.
Styling uses plain CSS with `--ij-*` tokens mapped to VS Code's `--vscode-*` theme
variables.

## Alternatives considered

- **React** — same model, ~10× the bundle size for no feature we need.
- **Vanilla DOM** — no component model; list rendering and state get error-prone.
- **`@vscode/webview-ui-toolkit`** — deprecated, and its components do not match the
  IntelliJ look.
- **JSON-RPC library** — more machinery than a typed union for a handful of messages.

## Sources / Prior art

- Spec §13, §15.
- Preact: <https://preactjs.com/>.
- VS Code Webview UX guidelines: <https://code.visualstudio.com/api/ux-guidelines/webviews>.
- Theme color variables in webviews: <https://code.visualstudio.com/api/extension-guides/webview#theming-webview-content>.

## Consequences

- Positive: small bundles, fast startup; protocol changes fail type-checking on both sides.
- Negative: no runtime validation of messages — both sides must ship together (they do,
  in one VSIX).
- Follow-ups: list virtualization, if very large result sets become slow.
