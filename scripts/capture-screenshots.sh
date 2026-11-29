#!/usr/bin/env bash
# Regenerates the README images in docs/screenshots/.
#
#   npm run screenshots
#
# Packages the extension, installs the VSIX into a throwaway profile of a real
# VS Code and captures it (see scripts/screenshots/run.mjs). Set
# VSCODE_TEST_EXECUTABLE to use a local VS Code instead of the one downloaded into
# .vscode-test/. On headless Linux, run it under `xvfb-run -a`.
set -euo pipefail

cd "$(dirname "$0")/.."
npm run package
node scripts/screenshots/run.mjs "$@"
