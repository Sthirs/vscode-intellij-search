// ---------------------------------------------------------------------------
// Generates the screenshots embedded in README.md.
//
//   npm run screenshots
//
// scripts/capture-screenshots.sh packages the extension first; this script then
// installs that VSIX into a throwaway VS Code profile, exactly as a user installs
// the one attached to a GitHub release, opens a generated demo workspace and runs
// driver.cjs inside the extension host.
//
// The driver opens the popups through the extension's commands, then types and
// captures through the Chrome DevTools Protocol of the VS Code window (VS Code is
// Electron, so `--remote-debugging-port` exposes it). No browser automation
// dependency is needed: Node's built-in fetch and WebSocket speak CDP.
//
// Why a VSIX and not `--extensionDevelopmentPath=<repo>`: in an Extension
// Development Host the workbench never applies the icon theme of the extension
// under development from `workbench.iconTheme`; it falls back to a built-in one.
//
// This is a doc-asset generator, not a test: it is not part of `npm test` or CI.
// ---------------------------------------------------------------------------
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { downloadAndUnzipVSCode, resolveCliArgsFromVSCodeExecutablePath, runTests } from '@vscode/test-electron';

import { writeDemoWorkspace } from './workspace.mjs';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT_DIR = join(ROOT, 'docs/screenshots');

/**
 * Pinned look, so the committed images do not depend on the machine running this:
 * a fixed theme, the extension's icon theme and nothing that pops up uninvited.
 */
const SETTINGS = {
  'workbench.colorTheme': 'Default Dark Modern',
  'workbench.iconTheme': 'intellij-new-ui',
  'workbench.startupEditor': 'none',
  'workbench.tips.enabled': false,
  'workbench.enableExperiments': false,
  'workbench.secondarySideBar.defaultVisibility': 'hidden',
  'workbench.layoutControl.enabled': false,
  'window.titleBarStyle': 'custom',
  'window.commandCenter': false,
  'window.zoomLevel': 0,
  'window.restoreWindows': 'none',
  'editor.minimap.enabled': false,
  'editor.fontSize': 14,
  'chat.disableAIFeatures': true,
  'telemetry.telemetryLevel': 'off',
  'update.mode': 'none',
  'extensions.autoUpdate': false,
  'extensions.ignoreRecommendations': true,
  'git.enabled': false,
  // The demo project has no node_modules: keep red squiggles and error badges out.
  'typescript.validate.enable': false,
  'javascript.validate.enable': false,
  'problems.decorations.enabled': false,
  'security.workspace.trust.enabled': false,
  // The driver fakes focus through CDP; the real window may stay in the background.
  'intellijSearch.closeOnFocusLoss': false,
};

/**
 * `runTests` needs a development extension to host the driver. This empty one
 * contributes nothing, so the installed VSIX is what gets photographed.
 */
const DRIVER_EXTENSION = {
  name: 'intellij-search-screenshots',
  publisher: 'local',
  version: '0.0.0',
  engines: { vscode: '*' },
};

function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.unref();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

const { name, version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const vsix = join(ROOT, `${name}-${version}.vsix`);
if (!existsSync(vsix)) {
  throw new Error(`${vsix} not found. Run \`npm run package\` first (npm run screenshots does).`);
}

const temp = mkdtempSync(join(tmpdir(), 'intellij-search-shots-'));
// The popups show absolute paths: keep the workspace at a short, stable one.
const demoRoot = join(tmpdir(), 'intellij-search-demo');
try {
  rmSync(demoRoot, { recursive: true, force: true });
  // Not recursive: fails if anyone re-created the predictable path in between.
  mkdirSync(demoRoot, { mode: 0o700 });
  const workspace = join(demoRoot, 'inventory-service');
  const userData = join(temp, 'user-data');
  const extensions = join(temp, 'extensions');
  const driverExtension = join(temp, 'driver-extension');
  for (const dir of [workspace, join(userData, 'User'), extensions, driverExtension, OUT_DIR]) {
    mkdirSync(dir, { recursive: true });
  }
  writeDemoWorkspace(workspace);
  writeFileSync(join(userData, 'User/settings.json'), JSON.stringify(SETTINGS, null, 2));
  writeFileSync(join(driverExtension, 'package.json'), JSON.stringify(DRIVER_EXTENSION, null, 2));

  // Set VSCODE_TEST_EXECUTABLE (e.g. /usr/share/code/code) to use a local install.
  const executable = process.env.VSCODE_TEST_EXECUTABLE ?? (await downloadAndUnzipVSCode('stable'));
  const [cli, ...cliArgs] = resolveCliArgsFromVSCodeExecutablePath(executable, { reuseMachineInstall: true });
  const install = spawnSync(
    cli,
    [...cliArgs, `--user-data-dir=${userData}`, `--extensions-dir=${extensions}`, '--install-extension', vsix],
    { stdio: 'inherit' },
  );
  if (install.status !== 0) throw new Error(`Installing ${vsix} failed`);

  const port = await freePort();
  await runTests({
    vscodeExecutablePath: executable,
    extensionDevelopmentPath: driverExtension,
    extensionTestsPath: join(ROOT, 'scripts/screenshots/driver.cjs'),
    extensionTestsEnv: { SHOTS_CDP_PORT: String(port), SHOTS_OUT_DIR: OUT_DIR },
    launchArgs: [
      workspace,
      `--user-data-dir=${userData}`,
      // Holds only the VSIX installed above, so no other extension gets in the picture.
      `--extensions-dir=${extensions}`,
      `--remote-debugging-port=${port}`,
      '--disable-workspace-trust',
      '--skip-welcome',
      '--skip-release-notes',
    ],
  });
  console.log(`Screenshots written to ${OUT_DIR}`);
} finally {
  rmSync(temp, { recursive: true, force: true });
  rmSync(demoRoot, { recursive: true, force: true });
}
