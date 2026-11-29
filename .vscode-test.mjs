import { defineConfig } from '@vscode/test-cli';

// Set VSCODE_TEST_EXECUTABLE (e.g. /usr/share/code/code) to test against a local install instead of downloading one.
const executable = process.env.VSCODE_TEST_EXECUTABLE;

export default defineConfig({
  files: 'out/test/integration/**/*.test.js',
  workspaceFolder: 'test/fixtures/workspace',
  launchArgs: ['--disable-extensions', '--disable-workspace-trust'],
  mocha: { ui: 'tdd', timeout: 30000 },
  ...(executable ? { useInstallation: { fromPath: executable } } : {}),
});
