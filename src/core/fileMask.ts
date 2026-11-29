/**
 * Turn an IntelliJ file mask ("*.py, !*_test.py; *.ts") into ripgrep `-g` globs.
 * Patterns are globs, like in IntelliJ ("Makefile", "deep.txt" match exactly);
 * as a convenience a bare extension like ".py" becomes "*.py".
 */
export function parseFileMask(mask: string | null | undefined): string[] {
  if (!mask) return [];
  const globs: string[] = [];
  for (const rawPart of splitMask(mask)) {
    let part = rawPart.trim();
    if (!part) continue;
    let negated = false;
    if (part.startsWith('!')) {
      negated = true;
      part = part.slice(1).trim();
      if (!part) continue;
    }
    if (/^\.[^.*?[{/]+$/.test(part)) part = `*${part}`;
    globs.push(negated ? `!${part}` : part);
  }
  return globs;
}

/** Split on `,` / `;` outside `{…}` alternatives, `[…]` classes and backslash escapes. */
function splitMask(mask: string): string[] {
  const parts: string[] = [];
  let current = '';
  let braces = 0;
  let inClass = false;
  for (let i = 0; i < mask.length; i++) {
    const ch = mask[i];
    if (ch === '\\' && i + 1 < mask.length) {
      current += ch + mask[++i];
      continue;
    }
    if (inClass) {
      if (ch === ']') inClass = false;
    } else if (ch === '[') {
      inClass = true;
    } else if (ch === '{') {
      braces++;
    } else if (ch === '}' && braces > 0) {
      braces--;
    } else if ((ch === ',' || ch === ';') && braces === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

/** Glob string usable by VS Code's native search `filesToInclude`. */
export function maskToIncludePattern(mask: string | null | undefined): string {
  return parseFileMask(mask)
    .filter((g) => !g.startsWith('!'))
    .join(', ');
}

export function maskToExcludePattern(mask: string | null | undefined): string {
  return parseFileMask(mask)
    .filter((g) => g.startsWith('!'))
    .map((g) => g.slice(1))
    .join(', ');
}
