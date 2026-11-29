# IntelliJ Search for VS Code

IntelliJ IDEA's search popups and Project view look, in VS Code. If your hands
know `Ctrl+Shift+F` and `Ctrl+Shift+N` from IntelliJ, they work the same way here.

- **Find in Files**: full-text search with live results and a syntax-highlighted preview.
- **Search Everywhere › Files**: fuzzy search for files and folders, like *Go to File*.
- **IntelliJ New UI icon theme** and **Select Opened File** for the Explorer.

![Find in Files](docs/screenshots/find-in-files.png)

## What you get

### Find in Files — `Ctrl+Shift+F`

Type, and the matches appear as you type, with the match count and a preview of the
selected match. Text search uses the ripgrep that ships with VS Code.

- Query toggles: `Cc` match case (`Alt+C`), `W` words (`Alt+W`), `.*` regex (`Alt+X`) and multi-line.
- **File mask**: comma-separated globs, e.g. `*.ts, *.tsx, !*.test.ts`. `.py` is short for `*.py`.
- Scopes: **In Project**, **Module**, **Directory** and **Scope**.
- `↑/↓/PgUp/PgDn` move through the results and the preview follows. `Enter` or a
  double-click opens the file at the match. `Esc` closes the popup.
- `Ctrl+Enter` / **Open in Find Window** runs the same search in VS Code's Search view
  (or a Search Editor, with **Open results in new tab** checked).
- The pin button keeps the popup open when it loses focus.

### Search Everywhere — `Ctrl+Shift+N`

![Search Everywhere](docs/screenshots/search-everywhere.png)

Fuzzy search over files **and folders**, matched like IntelliJ:

- word starts: `ipa` → `infra-prod-appset.yaml`
- camel humps: `InvSer` → `InventoryService.java`
- path fragments: `argo/prod/cm`
- `name:line[:col]` jumps to a position

An empty query lists recently opened files. `Enter` opens a file; on a folder it reveals
and selects it in the Explorer. `Shift+Enter` (or the split icon) opens the file in the
right split. **Project Files** respects `.gitignore`, `files.exclude` and `search.exclude`;
**All Places** includes ignored files.

### Explorer — IntelliJ New UI icons and Select Opened File

![Explorer with the IntelliJ New UI icon theme](docs/screenshots/explorer.png)

- **IntelliJ New UI file icon theme**: IntelliJ's module icon for the workspace root,
  and its folder and file-type icons, in light and dark variants. Pick it with
  **Preferences: File Icon Theme** → *IntelliJ New UI*. Icons are chosen by file
  name, so IntelliJ's source/test roots and content-based icons (e.g. Kubernetes
  manifests) are not reproduced.
- **Select Opened File** — `Alt+Shift+1`, or the crosshair button in the Explorer's
  title bar — expands the Explorer to the active file and selects it.

### Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+Shift+F` | Find in Files |
| `Ctrl+Shift+N` | Search Everywhere › Files |
| `Alt+Shift+1` | Select Opened File (replaces *Move Editor into First Group* on Linux and Windows) |
| `Ctrl+Shift+A` | Command Palette, like IntelliJ's *Find Action*. `Ctrl+Shift+P` and `F1` still work |

On macOS the shortcuts use `Cmd` (except `Alt+Shift+1`), and Search Everywhere is
`Cmd+Shift+O`, as in IntelliJ.

## Install

The extension is distributed as a `.vsix` file attached to each
[GitHub release](https://github.com/Sthirs/vscode-intellij-search/releases). It is not
on the VS Code Marketplace or Open VSX. It requires **VS Code 1.146 or later**; only
the newest VS Code is supported.

1. Download `intellij-search-<version>.vsix` from the
   [latest release](https://github.com/Sthirs/vscode-intellij-search/releases/latest),
   or with the GitHub CLI:

   ```bash
   gh release download --repo Sthirs/vscode-intellij-search --pattern '*.vsix'
   ```

2. Install it:

   ```bash
   code --install-extension intellij-search-0.1.0.vsix  # x-release-please-version
   ```

   Or, in VS Code: Extensions view → **⋯** → **Install from VSIX…** and pick the file.

3. Optional: select the icon theme with **Preferences: File Icon Theme** → *IntelliJ New UI*.

To update, download the new release and install it the same way. To remove it:
`code --uninstall-extension sthirs.intellij-search`.

### Keybinding conflicts

If a shortcut still opens VS Code's own search or a new window, another extension or a
user keybinding is bound to the same key. A common one is the **IntelliJ IDEA
Keybindings** extension (`k--kato.intellij-idea-keybindings`), which binds
`Ctrl+Shift+F` to the native search. VS Code does not let either extension decide which
binding wins, but your user keybindings always do. Open **Preferences: Open Keyboard
Shortcuts (JSON)** and add:

```jsonc
[
  {
    "key": "ctrl+shift+f",           // "cmd+shift+f" on macOS
    "command": "intellijSearch.findInFiles"
  },
  // only needed if Ctrl+Shift+N still opens a new window:
  { "key": "ctrl+shift+n", "command": "intellijSearch.searchEverywhere" }
]
```

To find out what else uses a key, open **Preferences: Open Keyboard Shortcuts**, click
the keyboard icon (**Record Keys**) and press the shortcut.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `intellijSearch.maxResults` | `2000` | Maximum matches collected by Find in Files |
| `intellijSearch.ripgrepPath` | `""` | Custom ripgrep binary. By default it uses VS Code's bundled rg, then `rg` on PATH |
| `intellijSearch.respectGitignore` | `true` | Skip gitignored files |
| `intellijSearch.closeOnFocusLoss` | `true` | Close the popup when it loses focus (unless pinned) |

## License

MIT, see [`LICENSE`](LICENSE). The file icons come from
[IntelliJ IDEA Community Edition](https://github.com/JetBrains/intellij-community) and
are licensed under the Apache License 2.0, see [`NOTICE`](NOTICE).

Contributing: see [`docs/development.md`](docs/development.md).
