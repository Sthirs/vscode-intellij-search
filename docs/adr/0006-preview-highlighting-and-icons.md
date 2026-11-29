# ADR-0006: Preview highlighting with Shiki and the user's themes

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

The Find in Files preview must look like the user's editor: same syntax colours, same
theme (spec §9). Search Everywhere rows must show the same file icons as the Explorer
(spec §10). Webviews cannot embed a Monaco editor from VS Code, and VS Code exposes no
API to tokenize text or to resolve a file icon for a webview.

## Decision

We will tokenize preview windows in the host with **Shiki** (TextMate grammars,
the same engine family VS Code uses), loading the user's **active color theme** JSON
from its extension (following `include`), and send tokens (text, colour, font style)
to the webview. File icons are resolved in the host by reading the active **file icon
theme** JSON from its extension and applying VS Code's association rules; the webview
receives SVG URIs or font glyphs.

## Alternatives considered

- **Open a real editor for the preview** — leaves the popup; IntelliJ shows it inline.
- **highlight.js / Prism** — their own themes, so colours would not match the editor.
- **Monaco in the webview** — a multi-megabyte bundle, and still not the user's theme
  without the same theme loading.
- **Codicons only** — simpler, but rows would not look like the Explorer.

## Sources / Prior art

- Spec §9, §10.
- Shiki: <https://shiki.style/>.
- VS Code color theme and file icon theme formats:
  <https://code.visualstudio.com/api/extension-guides/color-theme>,
  <https://code.visualstudio.com/api/extension-guides/file-icon-theme>.

## Consequences

- Positive: previews and icons match the user's setup, including light and high-contrast themes.
- Negative: Shiki and its grammars add to the bundle; theme and icon files are read
  from other extensions' folders, whose formats we must keep following; semantic
  highlighting is not reproduced.
- Follow-ups: none known.
