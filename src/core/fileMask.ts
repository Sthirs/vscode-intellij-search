/**
 * Turn an IntelliJ file mask ("*.py, !*_test.py; *.ts") into ripgrep `-g` globs.
 * Patterns are globs, like in IntelliJ ("Makefile", "deep.txt" match exactly);
 * as a convenience a bare extension like ".py" becomes "*.py".
 */
export function parseFileMask(mask: string | null | undefined): string[] {
  if (!mask) return [];
  const globs: string[] = [];
  for (const rawPart of mask.split(/[,;]/)) {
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
