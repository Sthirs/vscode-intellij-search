import { describe, expect, it } from 'vitest';
import { locateRipgrep, ripgrepCandidates } from '../../src/services/rgLocator';

describe('rgLocator', () => {
  const base = { appRoot: '/app', platform: 'linux' as const, arch: 'x64', envPath: '/usr/bin:/bin' };

  it('prefers the configured path, then VS Code bundles, then PATH', () => {
    expect(ripgrepCandidates({ ...base, configured: '/custom/rg' })).toEqual([
      '/custom/rg',
      '/app/node_modules.asar.unpacked/@vscode/ripgrep/bin/rg',
      '/app/node_modules.asar.unpacked/@vscode/ripgrep-universal/bin/linux-x64/rg',
      '/app/node_modules/@vscode/ripgrep/bin/rg',
      '/app/node_modules/@vscode/ripgrep-universal/bin/linux-x64/rg',
      '/usr/bin/rg',
      '/bin/rg',
    ]);
  });

  it('returns the first existing candidate', () => {
    const exists = (p: string) => p === '/app/node_modules.asar.unpacked/@vscode/ripgrep-universal/bin/linux-x64/rg' || p === '/usr/bin/rg';
    expect(locateRipgrep({ ...base, exists })).toBe('/app/node_modules.asar.unpacked/@vscode/ripgrep-universal/bin/linux-x64/rg');
    expect(locateRipgrep({ ...base, exists: () => false })).toBeUndefined();
  });

  it('uses rg.exe on Windows', () => {
    expect(ripgrepCandidates({ ...base, platform: 'win32', envPath: '' }).every((p) => p.endsWith('rg.exe'))).toBe(true);
  });
});
