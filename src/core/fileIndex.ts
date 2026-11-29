import type { RankCandidate } from './ranker';

export interface IndexEntry extends RankCandidate {
  /** Absolute path (`/` separated). */
  id: string;
  name: string;
  /** Relative directory inside the root ("" for top-level), or the absolute path for the root itself. */
  dir: string;
  isFolder: boolean;
  isRoot: boolean;
  rootName: string;
  rootPath: string;
  /** Path relative to the root, "" for the root itself. */
  rel: string;
}

interface RootData {
  name: string;
  path: string;
  files: Set<string>;
  /** relative dir → number of files/explicit folders beneath it (including itself). */
  folders: Map<string, number>;
  explicitFolders: Set<string>;
}

function normalizeRel(rel: string): string {
  return rel.replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/^\/+|\/+$/g, '');
}

function parentDirs(rel: string): string[] {
  const out: string[] = [];
  let i = rel.lastIndexOf('/');
  while (i > 0) {
    out.push(rel.slice(0, i));
    i = rel.lastIndexOf('/', i - 1);
  }
  return out;
}

function join(root: string, rel: string): string {
  if (!rel) return root;
  return root.endsWith('/') ? root + rel : `${root}/${rel}`;
}

/** In-memory index of files plus the folders derived from them, for several roots. */
export class FileIndex {
  private readonly roots = new Map<string, RootData>();
  private cache: IndexEntry[] | undefined;

  setRoot(rootPath: string, rootName: string, relFiles: Iterable<string>): void {
    const data: RootData = {
      name: rootName,
      path: rootPath,
      files: new Set(),
      folders: new Map(),
      explicitFolders: new Set(),
    };
    this.roots.set(rootPath, data);
    for (const f of relFiles) this.addFileTo(data, normalizeRel(f));
    this.cache = undefined;
  }

  removeRoot(rootPath: string): void {
    this.roots.delete(rootPath);
    this.cache = undefined;
  }

  hasRoot(rootPath: string): boolean {
    return this.roots.has(rootPath);
  }

  addFile(rootPath: string, rel: string): void {
    const data = this.roots.get(rootPath);
    if (!data) return;
    this.addFileTo(data, normalizeRel(rel));
    this.cache = undefined;
  }

  addFolder(rootPath: string, rel: string): void {
    const data = this.roots.get(rootPath);
    const r = normalizeRel(rel);
    if (!data || !r || data.explicitFolders.has(r)) return;
    data.explicitFolders.add(r);
    this.increment(data, [r, ...parentDirs(r)]);
    this.cache = undefined;
  }

  /** Remove a file, or a folder with everything beneath it. */
  remove(rootPath: string, rel: string): void {
    const data = this.roots.get(rootPath);
    const r = normalizeRel(rel);
    if (!data || !r) return;
    if (data.files.delete(r)) {
      this.decrement(data, parentDirs(r));
    } else {
      const prefix = `${r}/`;
      for (const f of [...data.files]) {
        if (f.startsWith(prefix)) {
          data.files.delete(f);
          this.decrement(data, parentDirs(f));
        }
      }
      for (const d of [...data.explicitFolders]) {
        if (d === r || d.startsWith(prefix)) {
          data.explicitFolders.delete(d);
          this.decrement(data, [d, ...parentDirs(d)]);
        }
      }
    }
    this.cache = undefined;
  }

  get fileCount(): number {
    let n = 0;
    for (const r of this.roots.values()) n += r.files.size;
    return n;
  }

  entries(): IndexEntry[] {
    if (this.cache) return this.cache;
    const out: IndexEntry[] = [];
    for (const root of this.roots.values()) {
      out.push({
        id: root.path,
        name: root.name,
        // IntelliJ shows the project's full path next to its name.
        dir: root.path,
        isFolder: true,
        isRoot: true,
        rootName: root.name,
        rootPath: root.path,
        rel: '',
      });
      for (const f of root.files) out.push(this.entryFor(root, f, false));
      for (const d of root.folders.keys()) out.push(this.entryFor(root, d, true));
    }
    this.cache = out;
    return out;
  }

  private entryFor(root: RootData, rel: string, isFolder: boolean): IndexEntry {
    const slash = rel.lastIndexOf('/');
    return {
      id: join(root.path, rel),
      name: slash === -1 ? rel : rel.slice(slash + 1),
      dir: slash === -1 ? '' : rel.slice(0, slash),
      isFolder,
      isRoot: false,
      rootName: root.name,
      rootPath: root.path,
      rel,
    };
  }

  private addFileTo(data: RootData, rel: string): void {
    if (!rel || data.files.has(rel)) return;
    data.files.add(rel);
    this.increment(data, parentDirs(rel));
  }

  private increment(data: RootData, dirs: string[]): void {
    for (const d of dirs) data.folders.set(d, (data.folders.get(d) ?? 0) + 1);
  }

  private decrement(data: RootData, dirs: string[]): void {
    for (const d of dirs) {
      const n = (data.folders.get(d) ?? 0) - 1;
      if (n <= 0) data.folders.delete(d);
      else data.folders.set(d, n);
    }
  }
}
