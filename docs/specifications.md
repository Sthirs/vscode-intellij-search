# IntelliJ Search — Specifications

IntelliJ Search is a VS Code extension that brings IntelliJ IDEA's **Find in Files** and **Search Everywhere › Files** popups to VS Code, together with the look of IntelliJ's *Project* view for the Explorer: the IntelliJ New UI file icon theme and *Select Opened File*. The extension host is **TypeScript** on Node; the popups are **Preact** apps rendered in webviews. Text search and file listing are done by **ripgrep**. The extension is packaged as a `.vsix` and distributed only as an asset of its GitHub releases.

---

## Table of contents

1. [Glossary](#1-glossary)
2. [Architecture overview](#2-architecture-overview)
3. [Commands and keybindings](#3-commands-and-keybindings)
4. [Popup behaviour](#4-popup-behaviour)
5. [Find in Files](#5-find-in-files)
6. [Search Everywhere](#6-search-everywhere)
7. [Matching and ranking](#7-matching-and-ranking)
8. [File index](#8-file-index)
9. [Preview](#9-preview)
10. [File icons](#10-file-icons)
11. [Settings](#11-settings)
12. [Persisted state](#12-persisted-state)
13. [Message protocol](#13-message-protocol)
14. [ripgrep](#14-ripgrep)
15. [Security](#15-security)
16. [Build and packaging](#16-build-and-packaging)
17. [Testing](#17-testing)
18. [Continuous integration and releases](#18-continuous-integration-and-releases)
19. [Non-functional requirements](#19-non-functional-requirements)
20. [Limitations](#20-limitations)
21. [Explorer](#21-explorer)

---

## 1. Glossary

| Term | Meaning |
| --- | --- |
| **Popup** | One of the two search UIs. Technically a webview panel in the active editor group that fills the editor area ([ADR-0002](adr/0002-popups-as-webview-panels.md)). |
| **Host** | The extension code running in VS Code's extension host (`src/`). |
| **Webview app** | The Preact UI running inside a popup (`webview-ui/`). |
| **Workspace folder** | A root of the open VS Code workspace. IntelliJ calls these *modules*. |
| **Scope** | Which files Find in Files searches: *In Project*, *Module*, *Directory* or *Scope*. |
| **File mask** | A comma- or semicolon-separated list of globs that limits Find in Files to matching files. |
| **Index** | The in-memory list of files and folders that Search Everywhere matches against. |
| **Project Files / All Places** | The two Search Everywhere indexes: with and without ignore rules. |
| **MRU** | The per-workspace list of most recently opened files. |
| **Pinned** | A popup state in which focus loss does not close the popup. |

## 2. Architecture overview

```text
 keybinding / command
        │
        ▼
 extension.ts ── creates ──▶ FindInFilesPanel / SearchEverywherePanel  (src/webview, PopupPanel base)
        │                          │  ▲
        │                 postMessage  onDidReceiveMessage   (typed: src/shared/protocol.ts)
        │                          ▼  │
        │                    webview-ui/findInFiles, webview-ui/searchEverywhere   (Preact)
        │
        └── services (src/services): ripgrep runner, file index, highlighter (Shiki),
                                     icon theme, recent files, configuration
                         │
                         ▼
                  pure logic (src/core): ripgrep args/JSON parser, file mask, fuzzy matcher,
                                         ranker, query parser, file index, icon/theme resolution
```

- `src/core/` contains pure logic with no `vscode` import.
- `src/services/` wraps the VS Code API, the file system and child processes.
- `src/webview/` hosts the popups: `PopupPanel` is the shared base class.
- `src/shared/` contains the message protocol and helpers used by host and webviews.
- `webview-ui/` contains the two Preact apps and shared components.

Only one popup is open at a time: opening one disposes the other.

## 3. Commands and keybindings

| Command | Title | Default key (macOS) |
| --- | --- | --- |
| `intellijSearch.findInFiles` | Find in Files (IntelliJ) | `Ctrl+Shift+F` (`Cmd+Shift+F`) |
| `intellijSearch.searchEverywhere` | Search Everywhere: Files (IntelliJ) | `Ctrl+Shift+N` (`Cmd+Shift+O`), like IntelliJ's *Go to File*. Replaces VS Code's *New Window* binding. |
| `intellijSearch.selectOpenedFile` | Select Opened File | `Alt+Shift+1` (also on macOS) |
| `workbench.action.showCommands` (built-in) | Command Palette | `Ctrl+Shift+A` (`Cmd+Shift+A`), like IntelliJ's *Find Action*. `Ctrl+Shift+P` (`Cmd+Shift+P`) and `F1` keep working. |

- The extension activates when one of its commands runs (`activationEvents` is empty; VS Code derives them from `contributes.commands`).
- Running a command while its popup is already open reveals the existing popup and focuses its input instead of creating a new one.
- Find in Files pre-fills the query with the editor's selection when the selection is non-empty, a single line and at most 500 characters.
- When the workspace has folders, the Project Files index is built in the background 1.5 s after activation so the first Search Everywhere is instant.

## 4. Popup behaviour

Both popups share these rules (`src/webview/PopupPanel.ts`):

- A popup opens as a webview panel in the active editor column, takes focus, and retains its context while hidden.
- The popup fills the whole editor area, with no margin, border, rounded corners or shadow ([ADR-0002](adr/0002-popups-as-webview-panels.md)). A Search Everywhere popup made smaller by resizing ([§6.5](#65-size)) renders as a dialog centered horizontally at the top, over a backdrop; clicking the backdrop closes it.
- `Esc` closes the popup.
- Choosing a result closes the popup and then opens the target.
- **Focus loss** closes the popup when all of these are true:
  - `intellijSearch.closeOnFocusLoss` is `true`;
  - the popup is not pinned;
  - the host is not showing a native dialog for the popup (e.g. the directory picker);
  - 150 ms after the blur, the VS Code window itself still has focus — switching to another OS window does not close the popup;
  - focus has not returned to the popup within those 150 ms (the webview reports this with `focusRegained`).
- The pin button toggles *pinned*. The pinned state is persisted ([§12](#12-persisted-state)).
- Errors thrown while handling a webview message are logged and shown as `IntelliJ Search: <message>` error notifications. They never crash the popup.
- `↑/↓` move the selection, `PgUp/PgDn` move it by 10 rows.

## 5. Find in Files

### 5.1 Query field

- Typing starts a search 150 ms after the last keystroke. An empty query clears the results immediately.
- Toggles, each with an `aria-pressed` button and a shortcut:

| Toggle | Shortcut | Effect |
| --- | --- | --- |
| Match case (`Cc`) | `Alt+C` | Case-sensitive search. Off = case-insensitive. |
| Words (`W`) | `Alt+W` (also `Alt+O`) | Whole-word matches. |
| Regex (`.*`) | `Alt+X` (also `Alt+R`) | Query is a ripgrep regular expression. Off = fixed string. |

- **Clear** empties the query.
- **Multi-line** switches the input to a textarea. A query containing a newline — or, with Regex on, a `\n` escape — is searched in ripgrep multiline mode. In multi-line mode `Enter` inserts a newline.
- With Regex on, `$` also matches before a `\r\n` line ending (ripgrep `--crlf`).

### 5.2 File mask

- The *File mask* checkbox enables the mask; unchecked means `mask: null`. Clearing the mask text keeps the mask enabled and editable (an empty mask matches all files).
- The mask is split on `,` and `;` outside `{…}` alternatives and `[…]` classes, so `*.{ts,tsx}` is one glob. Each part is trimmed; empty parts are ignored.
- A part starting with `!` excludes files.
- Parts are globs, like in IntelliJ: `Makefile` matches exactly. A bare extension such as `.py` is short for `*.py`.
- The mask history keeps the 10 most recent distinct masks. It starts with `*.ts`, `*.py`, `*.yaml`, `*.json`, `*.md`.

### 5.3 Scopes

| Scope | Searches |
| --- | --- |
| **In Project** | All `file://` workspace folders. |
| **Module** | One workspace folder, chosen from a dropdown. |
| **Directory** | A directory typed or chosen with **…** (native folder picker), optionally **recursive**. Non-recursive means `--max-depth 1`. The directory history keeps the 10 most recent directories. |
| **Scope** | *Open Files* (every text tab with a `file://` URI, in all editor groups) or *Current File* (the last focused file editor). |

All scopes apply `.gitignore` (when `intellijSearch.respectGitignore` is on), `files.exclude` and `search.exclude` ([§14](#14-ripgrep)).

### 5.4 Results

- Results stream in batches (flushed every 40 ms) while ripgrep runs. A new search cancels the running one; stale results are never shown.
- The header shows `<n> matches in <m> files`. When `intellijSearch.maxResults` is reached, the search stops and the count shows `<n>+`.
- Each row shows the match line (leading whitespace stripped, at most 400 characters around the first match, with `…` for clipped parts), the highlighted match ranges, the file name and the line number.
- Match ranges are UTF-16 offsets, correct for multibyte text. A multi-line match is highlighted up to the end of its first line.
- ripgrep errors are shown in place of results. An invalid regex shows `Invalid regex: <detail>`. A ripgrep exit code 2 with partial results (e.g. unreadable files) is not an error.
- If ripgrep cannot be found, the error is `ripgrep not found. Set "intellijSearch.ripgrepPath" to a ripgrep binary.`

### 5.5 Actions

| Action | Key | Effect |
| --- | --- | --- |
| Open match | `Enter`, double-click | Closes the popup and opens the file in the active column as a non-preview editor, with the first match selected. |
| Open in Find Window | `Ctrl+Enter` / `Cmd+Enter`, button | Closes the popup and runs the same search in VS Code's Search view (`workbench.action.findInFiles`). |
| Open results in new tab | checkbox | With it checked, *Open in Find Window* opens a Search Editor (`search.action.openNewEditor`) instead. |

*Open in Find Window* maps the options as follows: query, regex, case and whole word are copied; the mask's positive globs become `filesToInclude` and its negated globs `filesToExclude`; Module and Directory scopes prefix the include globs with the directory (`<dir>/**/<glob>` recursive, `<dir>/<glob>` not); a non-recursive Directory scope also adds `<dir>/*/*` to `filesToExclude`, because VS Code extends include globs to their descendants; *Open Files* sets `onlyOpenEditors` (also for a Search Editor); *Current File* includes only that file, and does nothing when there is no current file on disk.

## 6. Search Everywhere

### 6.1 Query

- Typing searches 40 ms after the last keystroke.
- The query is matched against file **and folder** names and paths ([§7](#7-matching-and-ranking)).
- A query ending in `:line` or `:line:column` (1-based) matches on the part before the colon and opens the file at that position. A trailing `:` is ignored.
- An empty query lists the recently opened files (MRU) that are still in the index, most recent first.
- At most 100 results are shown.

### 6.2 Scope

| Scope | Contents |
| --- | --- |
| **Project Files** (default) | Files under the workspace folders, excluding `.git/`, `.gitignore`d files (when `intellijSearch.respectGitignore` is on), `files.exclude` and `search.exclude`. |
| **All Places** | Every file under the workspace folders except `.git/`. |

While an index is being built for the first time, the popup shows an *indexing* state.

### 6.3 Results

- Each row shows the item's icon from the active file icon theme ([§10](#10-file-icons)), its name, and its directory relative to its workspace folder, truncated in the middle when long. Matched characters are highlighted in both.
- Every workspace folder appears as a result itself, showing its absolute path.

### 6.4 Actions

| Action | Key | Effect |
| --- | --- | --- |
| Open file | `Enter`, click | Closes the popup and opens the file in the active column (non-preview), at `:line[:col]` if given. |
| Open in right split | `Shift+Enter`, split icon | As above, in the column beside the active one. |
| Reveal folder | `Enter` on a folder | Closes the popup and runs `revealInExplorer` on the folder. |

### 6.5 Size

- By default the popup fills the editor area ([§4](#4-popup-behaviour)).
- The left, right and bottom edges, and the bottom corners, are resize handles. The popup stays horizontally centered and anchored at the top, so dragging a side edge grows or shrinks both sides and the edge follows the pointer. While smaller than the editor area it has a border, rounded corners and a shadow.
- The bottom-right corner is a focusable *Resize popup* button: `←/→` change the width and `↑/↓` the height by 20 px (100 px with `Shift`).
- The size is clamped between 400 × 200 px and the editor area.
- Double-clicking a handle restores the default size.
- The size set by resizing is persisted ([§12](#12-persisted-state)); the default size is stored as `null`.
- The directory column is middle-truncated to a character budget derived from the popup width.

## 7. Matching and ranking

Search Everywhere matching is modelled on IntelliJ's *Goto File* (`MinusculeMatcher` with a leading `*`). It lives in `src/core/fuzzyMatcher.ts` and `src/core/ranker.ts`.

### 7.1 Name matching

- Matching is case-insensitive; an exact-case match scores slightly higher.
- Pattern characters must appear in order.
- The first fragment of the pattern may start anywhere in the name. Every later fragment (after a gap) must start at a **word start**: index 0, after a separator (`- _ . space / \ @ ( ) [ ]`), at a lower→upper camel hump, or at a letter↔digit boundary.
- Spaces and `*` in the pattern are ignored; a space forces the next character onto a word start.

Examples: `ipa` → `infra-prod-appset.yaml`; `SEP` → `SearchEverywherePanel.ts`.

### 7.2 Path matching

A pattern containing `/` is split into path fragments. The last fragment matches the name; earlier fragments must match directory segments in order. Example: `argo/prod/cm` → `…/argocd/overlays/production/argocd-cm.yaml`.

### 7.3 Ranking

Score = `tier × 10 000 + match score + MRU boost`, where:

| Tier | Condition (on the name part of the pattern, spaces removed, case-insensitive) |
| --- | --- |
| 3 | Name equals the pattern, with or without its extension. |
| 2 | Name starts with the pattern. |
| 1 | Any other match. |

- MRU boost = `max(0, 40 − MRU position)` (0 = most recent).
- Ties are broken, in order, by: files before folders; shorter name; shallower directory; path order.

## 8. File index

- Two indexes, **project** and **everywhere**, built lazily on first use with `rg --files` per `file://` workspace folder, in parallel ([ADR-0005](adr/0005-file-index-and-fuzzy-matching.md)).
- Folders are derived from the file paths; a folder exists while at least one indexed file or explicit folder is beneath it.
- A file-system watcher (`**/*`) keeps the indexes current:
  - a **deletion** removes the file, or the folder and everything beneath it, immediately;
  - a **creation** schedules a rebuild of every built index after 400 ms of quiet. The old index keeps serving results until the new one is ready, so ignore rules stay correct.
- Changing the workspace folders, `files.exclude`, `search.exclude`, `intellijSearch.respectGitignore` or `intellijSearch.ripgrepPath` discards both indexes.
- A failed build is not cached; the next request retries.

## 9. Preview

- The Find in Files preview follows the selected result, 60 ms after the selection settles.
- It shows the file name, its directory, and up to 400 lines before and after the match, with the focus line scrolled into view and the match ranges highlighted.
- Syntax highlighting uses Shiki with the user's **active color theme** (including themes that `include` a parent theme), and the language VS Code associates with the file name. Unknown languages render as plain text ([ADR-0006](adr/0006-preview-highlighting-and-icons.md)).
- Files larger than 2 MiB are previewed from their first 2 MiB.
- The 30 most recent highlighted windows are cached, keyed by file, file version and line window. Changing the color theme clears the cache.

## 10. File icons

- Search Everywhere shows icons from the user's active **file icon theme** (`workbench.iconTheme`), resolved like VS Code does: folder or root-folder names for folders; file names, file extensions (longest first, e.g. `test.ts` before `ts`) and language ids for files; then the theme's default file, folder or root-folder icon. The theme's `light` and `highContrast` overrides apply first in those theme kinds.
- Both SVG/PNG icon themes and font icon themes are supported. Font faces are passed to the webview as `@font-face` sources.
- Without an icon theme, or when it cannot be loaded, codicons (`file`, `folder`, `root-folder`) are used.
- Changing the icon theme, the color theme kind or the installed extensions reloads the theme.

## 11. Settings

| Setting | Type | Default | Meaning |
| --- | --- | --- | --- |
| `intellijSearch.maxResults` | number ≥ 1 | `2000` | Maximum number of matches collected by Find in Files. |
| `intellijSearch.ripgrepPath` | string | `""` | Path to a ripgrep binary. Empty = the one bundled with VS Code, then `rg` on `PATH`. |
| `intellijSearch.respectGitignore` | boolean | `true` | Skip files ignored by `.gitignore` in both popups. |
| `intellijSearch.closeOnFocusLoss` | boolean | `true` | Close the popup when it loses focus (unless pinned). |

The extension also reads `files.exclude`, `search.exclude` (only `true` entries), `workbench.iconTheme` and the active color theme.

## 12. Persisted state

Stored in the workspace `Memento` (`context.workspaceState`), so it is per workspace:

| Key | Contents |
| --- | --- |
| `intellijSearch.find.state` | Find in Files options (query, toggles, mask, scope), mask history, directory history, multi-line input, *open in new tab*, pinned. |
| `intellijSearch.everywhere.state` | Search Everywhere query, *All Places* flag, pinned, popup size (`null` = default). |
| `intellijSearch.recentFiles` | MRU: up to 50 absolute `/`-separated paths of `file://` editors, most recent first. |

- Webviews save their state 300 ms after the last change.
- Loading merges the saved state over the defaults in `src/shared/defaults.ts`, so state saved by an older version stays valid.

## 13. Message protocol

All host ↔ webview messages are discriminated unions (`type` field) in `src/shared/protocol.ts` ([ADR-0004](adr/0004-webview-ui-and-protocol.md)).

| Popup | Webview → host | Host → webview |
| --- | --- | --- |
| Find in Files | `ready`, `search`, `preview`, `open`, `openInFindWindow`, `pickDirectory`, `state`, `close`, `focusLost`, `focusRegained` | `init`, `results`, `preview`, `directoryPicked`, `reopen` |
| Search Everywhere | `ready`, `search`, `open`, `state`, `close`, `focusLost`, `focusRegained` | `init`, `results`, `reopen` |

- The webview sends `ready` once mounted; the host answers with `init` (saved state, workspace folders or icon fonts, and the initial query).
- Every `search` and `preview` carries a `requestId`. The host echoes it; the webview ignores responses for older ids.
- Find in Files `results` messages carry `reset` (first batch of a request) and `done` (last).
- Webviews accept messages only from their own origin.

## 14. ripgrep

- **Location** (first existing wins): `intellijSearch.ripgrepPath`; VS Code's bundled `@vscode/ripgrep` or `@vscode/ripgrep-universal` under `vscode.env.appRoot` (`node_modules.asar.unpacked`, then `node_modules`); `rg` on `PATH` ([ADR-0003](adr/0003-ripgrep-search-engine.md)). The result is cached until the setting changes.
- **Common arguments:** `--no-config --hidden --no-require-git -g '!.git/'`, plus `-g '!<glob>'` for each `files.exclude` / `search.exclude` glob (`search.exclude` overrides `files.exclude` for the same glob; only `true` entries exclude), and `--no-ignore` when `respectGitignore` is off.
- **Text search:** `--json --max-filesize 20M`, `--case-sensitive` or `--ignore-case`, `--fixed-strings` unless regex, `--word-regexp` for words, `--multiline` when the query contains a newline (or, for a regex, a `\n` escape), `--crlf` for a regex, `-g` per mask glob placed before the exclusion globs so that settings exclusions win, `--max-depth 1` for non-recursive directories, then `-e <query> -- <paths>`.
- **File listing:** `--files` with the common arguments, run with the workspace folder as working directory. Exit code 2 with no files listed is an error; with files listed it is a partial listing and is kept.
- ripgrep is spawned with an argument array, never through a shell.
- JSON output is parsed incrementally; byte offsets are converted to UTF-16 offsets; non-UTF-8 paths and lines (`bytes` fields) are decoded from base64.

## 15. Security

- Webviews use a strict Content Security Policy: `default-src 'none'`; scripts only with a per-load nonce; images and fonts only from the webview resource origin and `data:`; styles from the resource origin and inline.
- `localResourceRoots` is limited to the extension's `dist/` folder plus, for Search Everywhere, the icon theme's extension folder.
- No network access. No telemetry.
- Child processes are spawned without a shell.
- The pre-commit checks include gitleaks and private key detection; CI runs CodeQL and Semgrep through the shared pull request checks.

## 16. Build and packaging

- esbuild bundles two outputs (`esbuild.mjs`):
  - `dist/extension.js` — the host, CommonJS, `platform: node`, `target: node24`, `vscode` external;
  - `dist/webview/{findInFiles,searchEverywhere}.{js,css}` — the webview apps, IIFE, `target: es2022`, Preact automatic JSX.
- `--production` cleans `dist/`, minifies and drops source maps.
- `npm run package` builds for production and runs `vsce package --no-dependencies`. Runtime dependencies (Preact, Shiki) are bundled, so `node_modules` is not shipped.
- `.vscodeignore` ships only `dist/`, `media/`, `package.json`, `README.md`, `LICENSE` and `NOTICE`.

## 17. Testing

Three levels ([ADR-0007](adr/0007-testing-strategy.md)):

| Level | Location | Runner | Covers |
| --- | --- | --- | --- |
| Unit | `test/unit/` | vitest, Node | Pure logic in `src/core` and `src/shared`. |
| UI | `test/ui/` | vitest, jsdom, `@testing-library/preact` | Webview apps against a mocked host API. |
| Integration | `test/integration/` | `@vscode/test-cli`, Mocha TDD | The extension in real VS Code against `test/fixtures/workspace`, with other extensions disabled. |

Every user-facing feature has at least one integration test. The host exposes a test API (`activate()` returns `{ __test }`) and panels expose `dispatch`, `onDidPost` and `lastSearch` so tests can drive popups without a rendered webview.

## 18. Continuous integration and releases

- **Tests workflow** (push to `main`, every PR): `npm ci`, typecheck, unit tests, UI tests, integration tests under `xvfb-run` against the latest stable VS Code, then `npm run package`.
- **Common Pull Request Checks**: the shared `repo-commons` workflow (pre-commit checks via prek, CodeQL with `.github/codeql/codeql-config.yml`, Semgrep). It fails on any non-suppressed finding.
- **Release Please** (push to `main`): maintains the release PR that bumps `package.json` and `CHANGELOG.md` from Conventional Commits. Merging it creates the tag and GitHub release.
- **Release** (release published, or manual with a tag): packages the VSIX, checks that the `package.json` version matches the tag, and uploads the VSIX to the release. It does not publish to the VS Code Marketplace or Open VSX ([ADR-0009](adr/0009-ci-release-and-versioning.md)).
- Renovate keeps dependencies and pinned action SHAs current ([ADR-0009](adr/0009-ci-release-and-versioning.md)).

## 19. Non-functional requirements

- **Responsiveness:** a popup is interactive as soon as it opens; search never blocks the UI. Results stream; superseded searches are cancelled.
- **Large workspaces:** Find in Files stops at `maxResults`; Search Everywhere returns at most 100 ranked results; previews tokenize at most ~800 lines.
- **Correctness of ranges:** match highlights are correct for multibyte (UTF-16 surrogate) text and non-UTF-8 files.
- **Platforms:** Linux, macOS and Windows. Paths in the index are `/`-separated.
- **Theming:** the popups follow the active color theme, including light and high-contrast.
- **Accessibility:** every action is reachable by keyboard; toggles expose `aria-pressed`; the dialogs have `role="dialog"` and labels.

## 20. Limitations

- VS Code has no API for floating windows, so each popup is an editor tab that fills the editor area ([ADR-0002](adr/0002-popups-as-webview-panels.md)).
- Only `file://` workspace folders are searched; virtual and remote-only file systems are not.
- Keybindings can conflict with other extensions (e.g. IntelliJ IDEA Keybindings binds `Ctrl+Shift+F`). VS Code does not let an extension win such a conflict; users fix it in their own keybindings (see the README).
- *Select Opened File*'s `Alt+Shift+1` replaces VS Code's default for *View: Move Editor into First Group* on Linux and Windows (macOS uses `Ctrl+Cmd+1` for it).
- The IntelliJ New UI icon theme chooses icons by name only: it cannot show IntelliJ's source, test, resources or excluded *roots* (which come from the project model) or content-based icons such as the Kubernetes plugin's.

## 21. Explorer

### 21.1 IntelliJ New UI icon theme

- The extension contributes the file icon theme **IntelliJ New UI** (id `intellij-new-ui`, `media/icon-theme/intellij-new-ui.json`). It is opt-in: the user selects it under *Preferences › File Icon Theme* ([ADR-0010](adr/0010-intellij-icon-theme.md)).
- The icons are IntelliJ IDEA's New UI SVGs from `JetBrains/intellij-community` (`platform/icons/src/expui/`, Apache License 2.0), vendored at a pinned commit by `scripts/fetch-intellij-icons.mjs`, which also generates the theme JSON. Each SVG starts with a comment naming its source; `NOTICE` carries the attribution.
- Dark and high-contrast themes use the `_dark` variants; light themes use the light ones (the theme's `light` section). An icon without an upstream `_dark` variant uses the light one in both.
- Icons do not change when a folder is expanded, like IntelliJ.

| Item | Icon (`expui/…`) |
| --- | --- |
| Workspace folder (root) | `nodes/module` |
| Folder | `nodes/folder` |
| `.github` | `nodes/folderGithub` |
| `node_modules` | `nodes/excludeRoot` |
| Any other file | `fileTypes/text` |
| `.gitignore`, `.dockerignore`, `.npmignore`, `.prettierignore`, `.eslintignore`, `.vscodeignore` | `fileTypes/ignored` |
| `Dockerfile`, `Containerfile` · `Jenkinsfile` · `.editorconfig` | `fileTypes/docker` · `jenkins` · `editorConfig` |
| `yaml`, `yml` · `json`, `jsonc`, `json5` · `md`, `markdown` · `xml` · `properties` · `toml` | `fileTypes/yaml` · `json` · `markdown` · `xml` · `properties` · `toml` |
| `js`, `mjs`, `cjs`, `jsx` · `ts`, `mts`, `cts`, `tsx` · `html`, `htm` · `css` · `vue` · `graphql`, `gql` | `fileTypes/javaScript` · `typeScript` · `html` · `css` · `vue` · `graphql` |
| `java` · `groovy` · `gradle`, `gradle.kts` · `c` · `cpp`, `cc`, `cxx`, `hpp` · `h` · `cs` | `fileTypes/java` · `groovy` · `gradle` · `c` · `cpp` · `h` · `Csharp` |
| `sh`, `bash`, `zsh` · `sql` · `tf`, `tfvars` · `http`, `rest` · `patch`, `diff` · `ipynb` | `fileTypes/shell` · `sql` · `terraform` · `http` · `patch` · `jupyter` |
| `txt`, `log` · `csv`, `tsv` · images · archives · fonts | `fileTypes/text` · `csv` · `image` · `archive` · `font` |

- File names win over extensions, which win over language ids (`shellscript`, `dockerfile`, `javascript`, `typescript`, …), as in every VS Code icon theme. Search Everywhere shows the same icons when the theme is active ([§10](#10-file-icons)).

### 21.2 Select Opened File

- The command `intellijSearch.selectOpenedFile` (*Select Opened File*) reveals and selects the active editor's resource in the Explorer, expanding its folders, with `revealInExplorer`.
- It is a button with IntelliJ's *locate* (crosshair) icon in the Explorer's title bar (`view/title`, `navigation` group, when `view == workbench.explorer.fileView`), and is bound to `Alt+Shift+1`.
- The resource is the active text editor's document, otherwise the active tab's input: custom editors (e.g. images), notebooks, and the modified side of text and notebook diffs. With no such editor, the command does nothing.
