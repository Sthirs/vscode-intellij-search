# ADR-0009: CI, releases and versioning

- **Status:** 🟢 accepted
- **Date:** 2026-11-29
- **Deciders:** IntelliJ Search maintainers

## Context

Every change must be type-checked, tested in real VS Code and packageable (spec §18).
Releases must produce a VSIX on GitHub and, optionally, publish to the VS Code
Marketplace and Open VSX, without hand-edited versions or changelogs. Repository-wide
checks (pre-commit, CodeQL, Semgrep) are shared with other repositories.

## Decision

We will use GitHub Actions with:

- a **Tests** workflow on every PR and push to `main` (typecheck, unit, UI,
  integration under `xvfb-run`, `npm run package`);
- the shared **repo-commons** pull request checks (pre-commit via prek, CodeQL, Semgrep);
- **Release Please** with Conventional Commits for versions and `CHANGELOG.md`, using a
  personal token so that the release it creates triggers the next workflow;
- a **Release** workflow on release publication that packages the VSIX, checks the
  version against the tag, uploads it and publishes to the Marketplace and Open VSX when
  `VSCE_PAT` / `OVSX_PAT` exist;
- **Renovate** for dependencies, with actions pinned by commit SHA.

## Alternatives considered

- **Manual `vsce publish`** — easy to forget the changelog or publish an untested build.
- **semantic-release** — also derives versions from commits, but publishes on every
  merge; Release Please batches changes into a reviewable release PR.
- **Dependabot** — cannot group the `engines.vscode` / `@types/vscode` bump (ADR-0008)
  as precisely as Renovate.

## Sources / Prior art

- Spec §18.
- Release Please: <https://github.com/googleapis/release-please>.
- Conventional Commits: <https://www.conventionalcommits.org/>.
- Publishing extensions: <https://code.visualstudio.com/api/working-with-extensions/publishing-extension>,
  Open VSX: <https://github.com/eclipse/openvsx/wiki/Publishing-Extensions>.

## Consequences

- Positive: versions and changelog follow from commit history; every release is built
  from a tested tag.
- Negative: PR titles must follow Conventional Commits; releases need the
  `MY_RELEASE_PLEASE_TOKEN` secret.
- Follow-ups: none.
