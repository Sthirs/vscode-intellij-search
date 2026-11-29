# ADR-0007: Testing strategy

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

Most bugs in a search extension are in ranges, offsets, argument building and ranking
(pure logic), in keyboard handling (webview), or in the interaction with VS Code and
ripgrep (host). Tests that launch VS Code take seconds each; pure tests take
milliseconds. CI runs on headless Linux (spec §17, §18).

## Decision

We will test at three levels:

- **Unit** — vitest in Node for `src/core` and `src/shared`, with recorded ripgrep JSON
  fixtures.
- **UI** — vitest with jsdom and `@testing-library/preact`, rendering the webview apps
  against a mocked `postMessage` and fake timers.
- **Integration** — `@vscode/test-cli` running real VS Code (latest stable, other
  extensions disabled) against `test/fixtures/workspace`, driving panels through the
  `__test` API returned by `activate()` and `panel.dispatch`.

Every user-facing feature has at least one integration test.

## Alternatives considered

- **Playwright against VS Code / code-server** — tests the rendered webview end to end,
  but is slow and brittle for a UI already covered by jsdom tests plus host integration tests.
- **Mocking the `vscode` module in unit tests** — mocks drift from the real API;
  keeping `vscode` out of `src/core` (ADR-0001) avoids the need.
- **Jest** — vitest shares esbuild-style transforms and is faster to configure for TSX.

## Sources / Prior art

- Spec §17.
- VS Code *Testing Extensions*: <https://code.visualstudio.com/api/working-with-extensions/testing-extension>.
- Testing Library guiding principles: <https://testing-library.com/docs/guiding-principles>.

## Consequences

- Positive: fast feedback for logic and UI; real VS Code and ripgrep behaviour verified in CI.
- Negative: the integration level does not see the rendered webview; webview ↔ host
  wiring is covered only through the typed protocol (ADR-0004). Integration tests need
  `xvfb-run` on Linux.
- Follow-ups: a rendered end-to-end smoke test, if webview ↔ host regressions slip through.
