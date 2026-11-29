# ADR-0005: In-memory file index and IntelliJ-style fuzzy matching

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

Search Everywhere must match on every keystroke (40 ms debounce) against all files
**and folders** in the workspace, with IntelliJ's matching rules — word starts, camel
humps, path fragments — and rank exact and prefix name matches and recently used files
first (spec §6–§8). Listing files on every query is too slow; VS Code's Quick Open
matcher is internal and behaves differently from IntelliJ's.

## Decision

We will keep two lazily built in-memory indexes per session — **project** (ignore
rules applied) and **everywhere** (only `.git/` excluded) — filled by `rg --files`
(ADR-0003), with folders derived from file paths. A file-system watcher applies
deletions immediately and triggers a debounced (400 ms) full rebuild on creation; the
old index serves until the new one is ready. Matching and ranking are our own pure
implementation in `src/core/fuzzyMatcher.ts` and `src/core/ranker.ts`, modelled on
IntelliJ's `MinusculeMatcher`.

## Alternatives considered

- **`workspace.findFiles` per query** — too slow for keystroke latency on large trees.
- **Incremental index updates on creation** — a new file's ignore status depends on
  `.gitignore` files we would have to re-evaluate ourselves; a rebuild by ripgrep is
  always correct.
- **A generic fuzzy library (fzf-style, Fuse.js)** — different semantics from IntelliJ
  (e.g. matches inside words after a gap), which is the point of the product.

## Sources / Prior art

- Spec §7, §8.
- IntelliJ Community `MinusculeMatcherImpl`: <https://github.com/JetBrains/intellij-community/blob/master/platform/util/text-matching/src/com/intellij/psi/codeStyle/MinusculeMatcherImpl.java>.
- IntelliJ *Search Everywhere* / *Goto File* behaviour: <https://www.jetbrains.com/help/idea/searching-everywhere.html>.

## Consequences

- Positive: matching is instant after the first build; behaviour is unit-tested and
  close to IntelliJ.
- Negative: memory grows with the workspace (one entry per file and folder); a burst of
  file creations rebuilds the whole index.
- Follow-ups: a cap or lazy folder derivation for very large workspaces; persisting the
  index across sessions.
