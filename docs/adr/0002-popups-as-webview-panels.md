# ADR-0002: Popups are webview panels styled as dialogs

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

The product is IntelliJ's floating search popups (spec §1, §4–§6): a query field with
toggles, scopes, a result list and a syntax-highlighted preview, closing on `Esc`, on
selection and on focus loss. VS Code has no extension API for floating windows. The
Quick Pick API floats but supports only a single list with simple items: no preview
pane, no scope tabs, no custom toggles.

## Decision

We will render each popup as a `WebviewPanel` in the active editor column, styled as
a centered dialog over a backdrop, and emulate modal behaviour in a shared
`PopupPanel` base class: close on `Esc`, on backdrop click, on selection and on focus
loss (unless pinned, unless a native dialog is open, and only if VS Code itself kept
focus after 150 ms). Only one popup is open at a time.

## Alternatives considered

- **Quick Pick (`window.createQuickPick`)** — floats and is native, but cannot show a
  preview, scopes or a file mask; Find in Files would lose most of its features.
- **Webview view in a sidebar or panel** — not modal, and permanently takes space.
- **Native Search view with custom keybindings** — no IntelliJ-style matching or popup UX.

## Sources / Prior art

- Spec §4, §20.
- VS Code Webview API: <https://code.visualstudio.com/api/extension-guides/webview>.
- VS Code issue tracker, requests for floating/modal webviews (not available as of VS Code 1.146).

## Consequences

- Positive: full control over layout, keyboard handling and preview.
- Negative: the popup is an editor tab — it appears in the tab bar and covers the
  active editor; focus-loss detection is heuristic.
- Follow-ups: switch to a floating surface if VS Code adds one.
