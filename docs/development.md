# Development

IntelliJ Search is a plain VS Code extension: no services, no containers. You build
it with esbuild, run it in an **Extension Development Host** with `F5`, and test it
at three levels: unit, webview UI and integration in real VS Code. The background
is in [ADR-0001](adr/0001-repository-layout.md) and [ADR-0007](adr/0007-testing-strategy.md).

```text
VS Code (Extension Development Host)
  └── dist/extension.js  ── spawns ──▶ ripgrep (bundled with VS Code)
        └── webview panels ──▶ dist/webview/{findInFiles,searchEverywhere}.{js,css}
```

## Contributing

Contributors (humans and coding agents) follow [`AGENTS.md`](../AGENTS.md). The
product specification is in [`specifications.md`](specifications.md) and the
architecture decisions in [`adr/`](adr/). Commits and PR titles follow
[Conventional Commits](https://www.conventionalcommits.org/), because Release Please
derives versions and the changelog from them ([Releasing](#releasing)).

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 24 (`.nvmrc`) | The Node major inside VS Code's extension host. `nvm use` reads `.nvmrc`. |
| VS Code | ≥ 1.146 (`engines.vscode`) | Only the newest VS Code is supported ([ADR-0008](adr/0008-supported-versions.md)). |
| [prek](https://github.com/j178/prek) | latest | Runs `.pre-commit-config.yaml` locally. `pre-commit` works too. |
| `xvfb-run` | any | Only for integration tests on headless Linux. |
| ripgrep | — | Not needed: VS Code ships one. Set `intellijSearch.ripgrepPath` to test another. |

## First-time setup

```bash
nvm use
npm install
npm run build
```

## Daily development

### Run the extension

Press `F5` (**Run Extension** in `.vscode/launch.json`). It opens an Extension
Development Host with the extension loaded from `dist/`.

Keep the bundles current while you work:

```bash
npm run watch          # esbuild in watch mode → dist/
```

After a rebuild, run **Developer: Reload Window** in the Extension Development Host.
Webview changes only need the popup to be closed and reopened if the host code did
not change.

### Debugging

- Host code: breakpoints in `src/` work in the `F5` session (source maps are on in
  development builds).
- Webview code: in the Extension Development Host run **Developer: Open Webview
  Developer Tools** while a popup is open.
- Host errors are logged with the `[intellij-search]` prefix in the Extension Host
  log and shown as `IntelliJ Search: …` notifications.

### Things to know

- `src/core/` must not import `vscode` — it is tested by plain vitest. Put new pure
  logic there and wire it up in `src/services/` or `src/webview/`
  ([AGENTS.md §4.2](../AGENTS.md#42-layering)).
- Add or change host ↔ webview messages in `src/shared/protocol.ts` first; both sides
  are type-checked against it.
- New persisted fields need a default in `src/shared/defaults.ts`.
- Popups close when they lose focus. To inspect one in the webview developer tools,
  pin it first or set `intellijSearch.closeOnFocusLoss` to `false`.
- Another extension may own `Ctrl+Shift+F` / `Ctrl+Shift+N`. The Extension Development
  Host loads your other extensions too; use **Preferences: Open Keyboard Shortcuts**
  → **Record Keys** to check, or start it with `--disable-extensions`.

## Configuration

User settings read by the extension are listed in
[specifications §11](specifications.md#11-settings). Environment variables used
during development:

| Variable | Used by | Meaning |
| --- | --- | --- |
| `VSCODE_TEST_EXECUTABLE` | `npm run test:integration` | Path to a local VS Code binary (e.g. `/usr/share/code/code`) instead of downloading one. |

## Testing

```bash
npm run typecheck          # tsc for the host and the webviews
npm run test:unit          # vitest, test/unit/**  (pure logic)
npm run test:ui            # vitest + jsdom, test/ui/**  (webview apps, mocked host)
npm run test:integration   # builds, compiles test/integration, runs real VS Code
npm test                   # all of the above
```

- **Unit** tests cover `src/core` and `src/shared`. ripgrep JSON fixtures live in
  `test/unit/fixtures/`.
- **UI** tests render the Preact apps with `@testing-library/preact` and a mocked
  `postMessage` (`test/ui/helpers.ts`: `mockApi`, `hostSend`, `flush`). They use fake
  timers, so advance them with `flush(ms)` past the debounce delays.
- **Integration** tests run with `@vscode/test-cli` (`.vscode-test.mjs`) against
  `test/fixtures/workspace`, with other extensions and workspace trust disabled. They
  drive panels through the test API returned by `activate()` and through
  `panel.dispatch(...)`, and observe what the host posts with `panel.onDidPost`.
  - The first run downloads the latest stable VS Code into `.vscode-test/`.
  - On headless Linux: `xvfb-run -a npm run test:integration`.
  - The fixture workspace has its own `.gitignore` and `.vscode/settings.json`
    (`files.exclude`) to test ignore rules. Changing fixtures can break counts in
    several tests.

Every user-facing feature needs at least one integration test
([AGENTS.md §4.3](../AGENTS.md#43-testing)).

### Pre-commit checks

```bash
prek run --all-files
```

Runs whitespace/JSON/YAML checks, gitleaks, codespell, actionlint, markdownlint and
the Renovate config validator. CI runs the same checks.

## Packaging

```bash
npm run package                                   # → intellij-search-<version>.vsix
code --install-extension intellij-search-<version>.vsix --force
```

`npm run package` makes a production build (minified, no source maps) and runs
`vsce package --no-dependencies`. Runtime dependencies are bundled by esbuild, so the
VSIX contains only what `.vscodeignore` allows: `dist/`, `media/`, `package.json`,
`README.md`, `LICENSE` and `NOTICE`. `vsce` fails if `@types/vscode` is newer than
`engines.vscode`.

## Releasing

See [ADR-0009](adr/0009-ci-release-and-versioning.md). Releases use
[release-please](https://github.com/googleapis/release-please) and Conventional Commits.
PR titles must follow them (for example `feat: …`, `fix: …`), because the merge commit
becomes the changelog entry.

1. Merging to `main` updates the release PR (`chore: release vX.Y.Z`). It bumps the
   `package.json` version, `CHANGELOG.md` and the version in the README's install
   command (the `x-release-please-version` marker).
2. Merging the release PR creates the tag and the GitHub release.
3. The **Release** workflow packages the VSIX and attaches it to the release. Users
   install it from there; nothing is published to the Marketplace or Open VSX.

| Repository secret | Required | Use |
| --- | --- | --- |
| `MY_RELEASE_PLEASE_TOKEN` | yes | Token for release-please. A release made with `GITHUB_TOKEN` would not start the Release workflow. |

## README screenshots

```bash
npm run screenshots
```

Regenerates `docs/screenshots/*.png`, the images in the README. Re-run it when the
popups or the icon theme change visibly, and commit the images.

`scripts/capture-screenshots.sh` runs `npm run package`, then
`scripts/screenshots/run.mjs`:

- writes a made-up demo project (`scripts/screenshots/workspace.mjs`) to a temporary
  directory;
- installs the VSIX into a throwaway VS Code profile with pinned settings (Dark Modern
  theme, IntelliJ New UI icons), the way a user installs a release;
- starts VS Code (the one in `.vscode-test/`, or `VSCODE_TEST_EXECUTABLE`) with
  `--remote-debugging-port` and runs `scripts/screenshots/driver.cjs` in its extension
  host.

The driver sets the scene through the VS Code API, waits on the extension's test API
for results, and types and captures through the Chrome DevTools Protocol, using Node's
built-in `fetch` and `WebSocket`; there is no browser automation dependency. Images
are 1440 px wide with the title bar cropped, and must weigh 20–500 KB (the
`check-added-large-files` hook limit). A VS Code window opens while it runs; on
headless Linux use `xvfb-run -a npm run screenshots`.

It installs a VSIX rather than using `--extensionDevelopmentPath`, because an Extension
Development Host does not apply the icon theme of the extension under development from
`workbench.iconTheme`. It is a doc-asset generator, not a test: it is not part of
`npm test` or CI.

## Vendored IntelliJ icons

The icons in `media/icon-theme/icons/` and `media/locate*.svg` are IntelliJ IDEA
Community Edition's New UI SVGs (Apache License 2.0), vendored at a pinned commit;
[`NOTICE`](../NOTICE) carries the attribution and each SVG names its source in its
first line. `scripts/fetch-intellij-icons.mjs` downloads them and generates the theme
JSON (`media/icon-theme/intellij-new-ui.json`). To refresh them, bump the commit in
the script and run:

```bash
node scripts/fetch-intellij-icons.mjs
```

Then check the Explorer in both a dark and a light theme, and run
`npm run screenshots` if the icons changed visibly.

## Updating VS Code / Node

When a new VS Code release is out, Renovate opens one PR that bumps `engines.vscode`
and `@types/vscode` together; it needs manual approval. When VS Code changes its
Node major, update `.nvmrc`, `@types/node` and the esbuild `target` (`node24`) by
hand ([ADR-0008](adr/0008-supported-versions.md)).

## Command reference

| Command | What it does |
| --- | --- |
| `npm run build` | Development build into `dist/` (with source maps). |
| `npm run watch` | Rebuild on change. |
| `npm run typecheck` | Type-check host (`tsconfig.json`) and webviews (`webview-ui/tsconfig.json`). |
| `npm run test:unit` | Unit tests. |
| `npm run test:ui` | Webview UI tests. |
| `npm run test:integration` | Integration tests in real VS Code. |
| `npm test` | Typecheck and all tests. |
| `npm run package` | Production build and `.vsix`. |
| `npm run screenshots` | Regenerate the README screenshots. |
| `prek run --all-files` | Pre-commit checks. |

## Repository structure

```text
src/
  extension.ts      activation, commands, test API
  core/             pure logic (no vscode import): fuzzy matcher, ranker, query parser,
                    ripgrep args + JSON parser, file mask, file index, icon/theme resolution
  services/         VS Code / fs / process wrappers: ripgrep runner + locator, file index
                    service, Shiki highlighter, icon theme, recent files, config
  webview/          PopupPanel base + FindInFilesPanel + SearchEverywherePanel
  shared/           host ↔ webview protocol, defaults, path formatting
webview-ui/
  findInFiles/      Find in Files Preact app (+ Preview)
  searchEverywhere/ Search Everywhere Preact app
  shared/           base.css tokens, hooks, icons, highlight overlay
test/
  unit/             vitest unit tests (+ ripgrep fixtures)
  ui/               vitest + jsdom webview tests
  integration/      @vscode/test-cli tests
  fixtures/workspace/  workspace opened by integration tests
media/              extension icon, Select Opened File icon, IntelliJ New UI icon theme
scripts/            fetch-intellij-icons.mjs: vendors the icons and generates the theme;
                    capture-screenshots.sh + screenshots/: README screenshot generator
docs/               specification, this guide, ADRs
esbuild.mjs         bundles host and webviews
```
