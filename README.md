# IntelliJ Search for VS Code

IntelliJ IDEA-style search popups and Project view look for VS Code:

| Shortcut | Popup | What it does |
| --- | --- | --- |
| `Ctrl+Shift+F` | **Find in Files** | Full-text search. The query field has toggles (clear, multi-line, `Cc` match case, `W` words, `.*` regex). Also: file mask, scopes (In Project / Module / Directory / Scope), live results with the match count, and a syntax-highlighted preview |
| `Ctrl+Shift+N` | **Search Everywhere › Files** | Fuzzy search over files **and folders**, like IntelliJ's *Go to File*. Enter opens a file. On a folder, Enter reveals and selects it in the Explorer |
| `Alt+Shift+1` | **Select Opened File** | Reveals and selects the active file in the Explorer. Also a crosshair button in the Explorer's title bar |
| `Ctrl+Shift+A` | Command Palette | Also here, like IntelliJ's *Find Action*. `Ctrl+Shift+P` and `F1` still work too |

On macOS the shortcuts use `Cmd` (except `Alt+Shift+1`); Search Everywhere is `Cmd+Shift+O`, as in IntelliJ.

The extension also ships the **IntelliJ New UI** file icon theme: IntelliJ's folder, module and file-type icons for the Explorer. Select it with **Preferences: File Icon Theme**.

## Install

Requires **VS Code 1.146 or later**. The extension targets only the newest VS Code: see [Supported versions](#supported-versions).

Build the package and install it:

```bash
npm install
npm run package                                  # → intellij-search-<version>.vsix
code --install-extension intellij-search-0.1.0.vsix  # x-release-please-version
```

Or, in VS Code, open the Extensions view → **⋯** → **Install from VSIX…** and pick the file. Then reload the window (**Developer: Reload Window**).

To update, run `npm run package` again and reinstall with `--force`. To remove it: `code --uninstall-extension sthirs.intellij-search`.

### Keybinding conflicts

If a shortcut still opens VS Code's own search or a new window, another extension or a user keybinding is binding the same key. A common one is the **IntelliJ IDEA Keybindings** extension (`k--kato.intellij-idea-keybindings`), which binds `Ctrl+Shift+F` to the native search. VS Code doesn't let either extension decide which binding wins.

Your user keybindings always win, so add the bindings there. Open **Preferences: Open Keyboard Shortcuts (JSON)** and add:

```jsonc
[
  {
    "key": "ctrl+shift+f",           // "cmd+shift+f" on macOS
    "command": "intellijSearch.findInFiles",
    // keeps the keymap's "Find in Folder" when a folder is focused in the Explorer
    "when": "!explorerResourceIsFolder || !filesExplorerFocus"
  },
  // only needed if Ctrl+Shift+N still opens a new window:
  { "key": "ctrl+shift+n", "command": "intellijSearch.searchEverywhere" }
]
```

To find out what else uses a key, open **Preferences: Open Keyboard Shortcuts**, click the keyboard icon (**Record Keys**) and press the shortcut.

## Find in Files

- Type to search. Text search is powered by the ripgrep that ships with VS Code.
- `↑/↓/PgUp/PgDn` select a result. The preview follows the selection.
- `Enter` or double-click opens the file at the match. `Esc` closes the popup.
- `Alt+C` toggles case, `Alt+W` words, `Alt+X` regex.
- File mask: comma-separated globs, e.g. `*.ts, *.tsx, !*.test.ts`. `.py` is short for `*.py`.
- `Ctrl+Enter` / **Open in Find Window** runs the same search in VS Code's Search view. With **Open results in new tab** checked, it opens a Search Editor instead.
- The pin button keeps the popup open when it loses focus.

## Search Everywhere

- Matching works like IntelliJ:
  - word starts: `ipa` → `infra-prod-appset.yaml`
  - camel humps: `SEP` → `SearchEverywherePanel.ts`
  - path fragments: `argo/prod/cm`
  - `name:line[:col]` jumps to a position
- An empty query lists recently opened files.
- `Shift+Enter` (or the split icon) opens the file in the right split.
- **Project Files** respects `.gitignore`, `files.exclude` and `search.exclude`. **All Places** includes ignored files.
- Icons come from your active file icon theme.
- The popup opens at full width. Drag its side or bottom edges to resize it; the size is remembered. Double-click an edge to go back to full width.

## Explorer

- **IntelliJ New UI icon theme** (**Preferences: File Icon Theme** → *IntelliJ New UI*): the workspace root gets IntelliJ's module icon, folders and common file types get IntelliJ's New UI icons, in light and dark variants. Icons are chosen by name, so IntelliJ's source/test roots and content-based icons (e.g. Kubernetes manifests) are not reproduced.
- **Select Opened File** (`Alt+Shift+1`, or the crosshair button in the Explorer's title bar) expands the Explorer to the active file and selects it. On Linux and Windows, `Alt+Shift+1` replaces VS Code's *Move Editor into First Group*.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `intellijSearch.maxResults` | `2000` | Maximum matches collected by Find in Files |
| `intellijSearch.ripgrepPath` | `""` | Custom ripgrep binary. By default it uses VS Code's bundled rg, then `rg` on PATH |
| `intellijSearch.respectGitignore` | `true` | Skip gitignored files |
| `intellijSearch.closeOnFocusLoss` | `true` | Close the popup when it loses focus (unless pinned) |

## Limitations

VS Code has no API for floating windows. Each popup is therefore a webview that opens as an editor tab, styled as a centered dialog. It closes on `Esc`, on selection, or when focus moves elsewhere in VS Code.

## Supported versions

The extension supports only the newest VS Code. Keep these versions in step:

| Item | Value | Rule |
| --- | --- | --- |
| `engines.vscode` and `@types/vscode` | `^1.146.0` | Must be equal. Renovate bumps both in one PR, which needs manual approval. |
| Node (`.nvmrc`, CI, `@types/node`, esbuild `target`) | 24 | The Node version inside VS Code. Change them all by hand when VS Code changes its Node major (see the VS Code release notes). |

## Releasing

Releases use [release-please](https://github.com/googleapis/release-please) and [Conventional Commits](https://www.conventionalcommits.org/). PR titles must follow it (for example `feat: …`, `fix: …`), because the merge commit becomes the changelog entry.

1. Merging to `main` updates the release PR (`chore: release vX.Y.Z`). It bumps the `package.json` version and `CHANGELOG.md`.
2. Merging the release PR creates the tag and the GitHub release.
3. The **Release** workflow packages the VSIX and attaches it to the release. The extension is distributed only through GitHub releases; it is not published to the VS Code Marketplace or Open VSX.

Repository secrets:

| Secret | Required | Use |
| --- | --- | --- |
| `MY_RELEASE_PLEASE_TOKEN` | yes | Token for release-please. A release made with `GITHUB_TOKEN` would not start the Release workflow. |

Before you push, run the pre-commit checks locally with `prek run --all-files`.

## Third-party icons

The icons in `media/icon-theme/icons/` and `media/locate*.svg` come from [IntelliJ IDEA Community Edition](https://github.com/JetBrains/intellij-community) and are licensed under the Apache License 2.0. See [`NOTICE`](NOTICE). To refresh them, bump the commit in `scripts/fetch-intellij-icons.mjs` and run `node scripts/fetch-intellij-icons.mjs`.

## Development

Contributors (humans and coding agents) follow [`AGENTS.md`](AGENTS.md). The product specification is in [`docs/specifications.md`](docs/specifications.md), the full development guide in [`docs/development.md`](docs/development.md), and architecture decisions in [`docs/adr/`](docs/adr/).

Use Node 24 (`nvm use` reads `.nvmrc`).

```bash
npm install
npm run build          # esbuild → dist/
npm run watch
npm test               # typecheck + unit + UI + integration
```

Press `F5` (**Run Extension**) to try it.

### Tests

- `npm run test:unit`: vitest tests for the pure logic in `src/core` (fuzzy matcher, ranking, ripgrep args/JSON parser, file index, icon themes, …).
- `npm run test:ui`: vitest + jsdom + @testing-library/preact tests for both webview apps, against a mocked host.
- `npm run test:integration`: @vscode/test-cli runs real VS Code against `test/fixtures/workspace`. Set `VSCODE_TEST_EXECUTABLE=/usr/share/code/code` to use a local install instead of downloading one. On headless Linux, wrap it in `xvfb-run -a`.

### Layout

```text
src/core/        pure logic (no vscode import)
src/services/    ripgrep runner, file index, icon theme, shiki highlighter, MRU
src/webview/     webview panel hosts (PopupPanel base + the two popups)
src/shared/      message protocol + helpers shared with the webviews
webview-ui/      Preact apps rendered inside the webviews
test/            unit / ui / integration tests + fixture workspace
```
