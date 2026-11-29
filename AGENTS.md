# IntelliJ Search — contribution methodology

> **Binding for every contributor — human and coding agent.** This file is the
> single authority on how work is done in this repository. When it contradicts a
> habit or a default, this file wins.

## 1. Start Here

Before any change, read:

- **[`docs/specifications.md`](docs/specifications.md)** — the canonical product
  specification: commands, popups, matching rules, settings, message protocol
  and architecture.
- **[`docs/development.md`](docs/development.md)** — the supported development
  workflow: prerequisites, build, debugging, tests, packaging and releases.
- **[`docs/adr/`](docs/adr/)** — architecture decisions.

**Hierarchy of truth:** Specification > ADRs > code. When the spec, an ADR, and
the code disagree, fix the higher layer — never silently diverge the code from
what the spec or an accepted ADR says.

## 2. Making changes

Follow the right process for the kind of change:

| Change type | Process |
| --- | --- |
| Product behaviour, features, shortcuts, settings or invariants | Edit [`docs/specifications.md`](docs/specifications.md). Requires human review. |
| Architectural, cross-cutting, or irreversible technical decision | Write an ADR (see [§3](#3-adr-rules)). Do not encode an irreversible decision in code alone. |
| Implementation of the spec or an ADR | Follow the spec and all accepted ADRs in the relevant domain. Use the commit trailer `Implements ADR-NNNN` when a change realises an accepted ADR. |

Commits and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/)
(`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `test:`, `refactor:`, `build:`).
Release Please derives versions and the changelog from them.

## 3. ADR Rules

Architecture Decision Records live in [`docs/adr/`](docs/adr/). Full process and
index: [`docs/adr/README.md`](docs/adr/README.md). Template:
[`docs/adr/template.md`](docs/adr/template.md).

These rules are **binding**:

1. **Accepted ADRs are binding** — for humans and coding agents alike.
2. **Accepted ADRs may be revised in place** when a decision is refined or
   changed: update the text, the Date and the index title, move a dropped option
   to *Alternatives considered*, and give the reason in the commit or PR.
   Supersede with a new ADR (status `superseded by ADR-NNNN`) only when the
   decision is replaced outright and the old one is worth keeping as history.
3. **Never reference an ADR number that does not exist yet.** Write the topic in
   the Consequences section; cite the number only after the file exists.
4. **Only humans change ADR status** (`proposed` → `accepted` / `rejected` /
   `superseded`).
5. **ADR numbers are permanent.** Never renumber, delete, or merge ADRs.
   Superseded ADRs stay as historical record.
6. **Cite your sources.** Every ADR must capture what informed the decision
   (spec section, prior ADR, external reference) — per the template's Sources section.

## 4. Project Rules

### 4.1 ADR compliance

- Every implementation **must** follow all accepted ADRs that apply to its domain.
- Cite `Implements ADR-NNNN` in the commit message when a change realises an
  accepted ADR.

### 4.2 Layering

- `src/core/` is pure logic and **never imports `vscode`**. Anything that can be
  tested without VS Code belongs there.
- `src/shared/` holds the host ↔ webview message protocol and helpers used on
  both sides. It never imports `vscode` or Preact.
- `src/services/` and `src/webview/` are the only places that talk to the VS Code
  API, spawn processes or touch the file system.
- `webview-ui/` never imports from `src/` except `src/shared/`.

### 4.3 Testing

- Every user-facing **feature** must have automated tests, including **at least
  one integration test** (`test/integration/`, real VS Code via `@vscode/test-cli`)
  covering its happy path.
- **Pure logic** in `src/core/` and `src/shared/`: vitest unit tests in `test/unit/`.
- **Webview behaviour** (keyboard handling, rendering, messages posted): vitest +
  jsdom + `@testing-library/preact` tests in `test/ui/`, against the mocked host
  in `test/ui/helpers.ts`.
- Fixture files for integration tests live in `test/fixtures/workspace/`.
- Pure refactors or bugfixes need tests where behaviour changes; trivial /
  mechanical refactors may skip new test coverage at reviewer discretion.

### 4.4 Message protocol

- Every message between the extension host and a webview is a member of a
  discriminated union in [`src/shared/protocol.ts`](src/shared/protocol.ts).
  Add or change a message there first; never post untyped objects.
- Persisted UI state (`workspaceState`) must stay backwards compatible: new
  fields get defaults in `src/shared/defaults.ts`, and loading merges saved state
  over the defaults.

### 4.5 UI

- Colours come from VS Code theme variables (`--vscode-*`), wrapped in the
  `--ij-*` tokens in `webview-ui/shared/base.css`. Raw hex values are only
  allowed as the fallback of a `var()`.
- Both dark, light and high-contrast themes must work.
- Every popup action is reachable by keyboard; shortcuts match IntelliJ IDEA's
  where one exists. Real `<button>`, `<input>` and `<label>` elements; toggle
  buttons use `aria-pressed`.
- Webviews keep the strict Content Security Policy from `PopupPanel` (nonce'd
  scripts only, no remote resources).

### 4.6 Supported versions

- Target only the newest VS Code. `engines.vscode` and `@types/vscode` must be
  equal; Node (`.nvmrc`, CI, `@types/node`, esbuild `target`) follows the Node
  major inside VS Code. See [ADR-0008](docs/adr/0008-supported-versions.md).

## For coding agents

Quick rules to follow on every change:

- **Revise accepted ADRs only through a reviewed PR.** Do not fabricate ADR
  numbers. Do not change ADR status.
- **Verify before declaring work done:**
  1. `npm run typecheck` — must pass.
  2. `npm run test:unit && npm run test:ui` — must pass.
  3. `npm run test:integration` — for any change to `src/` or `package.json`
     contributions. On headless Linux use `xvfb-run -a npm run test:integration`.
  4. `prek run --all-files` — pre-commit checks (markdownlint, codespell,
     actionlint, gitleaks, …).
  5. `npm run package` — when `package.json`, `.vscodeignore` or dependencies change.
- **Cite `Implements ADR-NNNN`** in the commit message when realising an
  accepted ADR.
- **Never import `vscode` from `src/core/` or `src/shared/`.**
- **The spec and accepted ADRs outrank any heuristics or defaults** you might
  otherwise apply. When in doubt, read [`docs/specifications.md`](docs/specifications.md)
  and [`docs/adr/`](docs/adr/).
