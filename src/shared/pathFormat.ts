/**
 * Shorten a `/`-separated directory the way IntelliJ does:
 * keep the first segment and as many trailing segments as fit, joined by "/.../".
 *   truncateMiddle("home/applications/immich/charts/common/templates", 30)
 *     → "home/.../common/templates"
 */
export function truncateMiddle(dir: string, maxChars: number): string {
  if (dir.length <= maxChars) return dir;
  const segments = dir.split('/');
  if (segments.length <= 2) return ellipsizeEnd(dir, maxChars);
  const head = segments[0];
  const tail: string[] = [];
  let length = head.length + '/.../'.length;
  for (let i = segments.length - 1; i > 0; i--) {
    const add = segments[i].length + (tail.length > 0 ? 1 : 0);
    if (length + add > maxChars) break;
    tail.unshift(segments[i]);
    length += add;
  }
  if (tail.length === 0) return ellipsizeEnd(`${head}/.../${segments[segments.length - 1]}`, maxChars);
  return `${head}/.../${tail.join('/')}`;
}

function ellipsizeEnd(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 1) return '…';
  return text.slice(0, maxChars - 1) + '…';
}

export function basename(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
  return normalized.slice(normalized.lastIndexOf('/') + 1);
}

export function dirname(path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/\/+$/, '');
  const i = normalized.lastIndexOf('/');
  return i <= 0 ? (i === 0 ? '/' : '') : normalized.slice(0, i);
}
