import * as esbuild from 'esbuild';

const watch = process.argv.includes('--watch');
const production = process.argv.includes('--production');

import { rmSync } from 'fs';
if (production) rmSync('dist', { recursive: true, force: true });

const common = { bundle: true, sourcemap: !production, minify: production, logLevel: 'info' };

const contexts = await Promise.all([
  esbuild.context({
    ...common,
    entryPoints: ['src/extension.ts'],
    outfile: 'dist/extension.js',
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    external: ['vscode'],
  }),
  esbuild.context({
    ...common,
    entryPoints: {
      findInFiles: 'webview-ui/findInFiles/main.tsx',
      searchEverywhere: 'webview-ui/searchEverywhere/main.tsx',
    },
    outdir: 'dist/webview',
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    jsx: 'automatic',
    jsxImportSource: 'preact',
    loader: { '.css': 'css' },
  }),
]);

if (watch) {
  await Promise.all(contexts.map((c) => c.watch()));
} else {
  await Promise.all(contexts.map((c) => c.rebuild()));
  await Promise.all(contexts.map((c) => c.dispose()));
}
