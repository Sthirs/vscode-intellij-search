# ADR-0010: IntelliJ New UI file icon theme from JetBrains' Apache-2.0 icons

- **Status:** 🟡 proposed
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

Users coming from IntelliJ IDEA want the Explorer to look like IntelliJ's *Project* view: the module
icon on the workspace root, outlined folders, and IntelliJ's file-type icons (spec §21.1). VS Code
lets extensions change Explorer icons only through a **file icon theme**, and only one icon theme is
active at a time, so folder icons cannot be layered over the user's current theme: a theme must cover
files too. VS Code themes map icons by folder name, file name, extension and language id; they have no
access to IntelliJ's project model (source/test/excluded roots) or file contents.

## Decision

We will contribute a static, opt-in SVG file icon theme, **IntelliJ New UI**, built from IntelliJ
IDEA's New UI icons in `JetBrains/intellij-community` (`platform/icons/src/expui/`, Apache License
2.0). `scripts/fetch-intellij-icons.mjs` downloads a fixed set of icons (light and `_dark`) at a pinned
commit, stamps each SVG with its source, and generates the theme JSON from one mapping table; the
output is committed under `media/icon-theme/` and attributed in `NOTICE`.

## Alternatives considered

- **Hand-drawn look-alikes** — no third-party licence, but they would not match IntelliJ, which is the
  point of the feature.
- **Folders-only theme** — VS Code cannot combine icon themes, so every file would show one generic
  icon; the Explorer would look worse than with any existing theme.
- **`FileDecorationProvider`** — can add badges and colours, not replace icons.
- **Fetching icons at build or run time** — needs network access in builds or at runtime (spec §15
  forbids the latter); vendoring keeps builds reproducible.
- **Activating the theme automatically** — overrides a user choice; selecting it stays with the user.

## Sources / Prior art

- Spec §10, §15, §21.
- [ADR-0006](0006-preview-highlighting-and-icons.md): Search Everywhere resolves icons from the
  active icon theme, so it picks this theme up unchanged.
- VS Code file icon theme guide: <https://code.visualstudio.com/api/extension-guides/file-icon-theme>.
- IntelliJ Platform icons and licence: <https://github.com/JetBrains/intellij-community/tree/master/platform/icons/src/expui>,
  <https://github.com/JetBrains/intellij-community/blob/master/LICENSE.txt>.

## Consequences

- Positive: the Explorer and Search Everywhere look like IntelliJ's New UI; no runtime code.
- Negative / trade-offs: icons are chosen by name only (no source/test roots, no content-based icons
  such as Kubernetes manifests); file types outside the mapping get the plain text icon; the vendored
  SVGs (~400 KB) are refreshed by hand when IntelliJ changes them; some upstream icons have no dark
  variant.
- Follow-ups: whether to map more folder names to IntelliJ's root icons (e.g. `src`, `test`), and
  whether to add icons from IntelliJ's open-source language plugins (Python, Kotlin, …).
