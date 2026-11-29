# Architecture Decision Records

Architecture Decision Records (ADRs) capture decisions that are architectural,
cross-cutting, or hard to reverse. The rules in [`AGENTS.md` §3](../../AGENTS.md#3-adr-rules)
are binding.

## Process

1. Copy [`template.md`](template.md) to `NNNN-short-title.md` (next free number).
2. Fill in context, decision, alternatives, sources and consequences. Set status `proposed`.
3. A human reviewer accepts or rejects the ADR. **Only humans change the status.**
4. Add the ADR to the index below, with its status shown via the colored bullet from the legend.
5. An accepted ADR may be revised in place, through a reviewed PR, when its decision is refined
   or changed (see [`AGENTS.md` §3](../../AGENTS.md#3-adr-rules)). A decision that is replaced
   outright gets a *new* ADR that supersedes the old one.
6. **ADR numbers are permanent.** Never renumber, delete, or merge ADRs — other ADRs, commits
   (`Implements ADR-NNNN`), and code may reference a number. Superseded ADRs stay as historical
   record (status `superseded by ADR-NNNN`).
7. **Never reference an ADR number that does not exist yet.** Expected follow-up decisions are
   described by topic in the Consequences section; the number is cited once the file exists.

## Index

Legend: 🟢 accepted · 🟡 proposed · 🔴 rejected · ⚪ superseded

| ADR | Title | Status |
| --- | --- | --- |
| [0001](0001-repository-layout.md) | Repository layout, layering and tooling | 🟢 accepted |
| [0002](0002-popups-as-webview-panels.md) | Popups are webview panels that fill the editor area | 🟢 accepted |
| [0003](0003-ripgrep-search-engine.md) | ripgrep is the text search and file listing engine | 🟢 accepted |
| [0004](0004-webview-ui-and-protocol.md) | Preact webviews with a typed message protocol | 🟢 accepted |
| [0005](0005-file-index-and-fuzzy-matching.md) | In-memory file index and IntelliJ-style fuzzy matching | 🟢 accepted |
| [0006](0006-preview-highlighting-and-icons.md) | Preview highlighting with Shiki and the user's themes | 🟢 accepted |
| [0007](0007-testing-strategy.md) | Testing strategy | 🟢 accepted |
| [0008](0008-supported-versions.md) | Support only the newest VS Code | 🟢 accepted |
| [0009](0009-ci-release-and-versioning.md) | CI, releases and versioning | 🟢 accepted |
| [0010](0010-intellij-icon-theme.md) | IntelliJ New UI file icon theme from JetBrains' Apache-2.0 icons | 🟢 accepted |
