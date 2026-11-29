import { describe, expect, it } from 'vitest';
import { FileIndex } from '../../src/core/fileIndex';

const ids = (index: FileIndex) => index.entries().map((e) => `${e.isFolder ? 'D' : 'F'} ${e.id}`).sort();

describe('FileIndex', () => {
  it('derives folders from files and includes the root', () => {
    const index = new FileIndex();
    index.setRoot('/ws', 'ws', ['a/b/c.txt', 'a/d.txt', 'top.md']);
    expect(ids(index)).toEqual(['D /ws', 'D /ws/a', 'D /ws/a/b', 'F /ws/a/b/c.txt', 'F /ws/a/d.txt', 'F /ws/top.md']);
    const root = index.entries().find((e) => e.isRoot)!;
    expect(root).toMatchObject({ name: 'ws', dir: '/ws', rel: '' });
    const c = index.entries().find((e) => e.id === '/ws/a/b/c.txt')!;
    expect(c).toMatchObject({ name: 'c.txt', dir: 'a/b', rel: 'a/b/c.txt', rootName: 'ws' });
  });

  it('removes folders once their last file is gone', () => {
    const index = new FileIndex();
    index.setRoot('/ws', 'ws', ['a/b/c.txt', 'a/d.txt']);
    index.remove('/ws', 'a/b/c.txt');
    expect(ids(index)).toEqual(['D /ws', 'D /ws/a', 'F /ws/a/d.txt']);
  });

  it('removes a whole folder subtree', () => {
    const index = new FileIndex();
    index.setRoot('/ws', 'ws', ['a/b/c.txt', 'a/d.txt', 'e.txt']);
    index.remove('/ws', 'a');
    expect(ids(index)).toEqual(['D /ws', 'F /ws/e.txt']);
    expect(index.fileCount).toBe(1);
  });

  it('adds files and explicit (empty) folders incrementally', () => {
    const index = new FileIndex();
    index.setRoot('/ws', 'ws', []);
    index.addFile('/ws', 'x/y.txt');
    index.addFile('/ws', 'x/y.txt'); // duplicate is ignored
    index.addFolder('/ws', 'empty/dir');
    expect(ids(index)).toEqual(['D /ws', 'D /ws/empty', 'D /ws/empty/dir', 'D /ws/x', 'F /ws/x/y.txt']);
    index.remove('/ws', 'empty');
    expect(ids(index)).toEqual(['D /ws', 'D /ws/x', 'F /ws/x/y.txt']);
  });

  it('normalizes windows separators and ./ prefixes', () => {
    const index = new FileIndex();
    index.setRoot('/ws', 'ws', ['./a\\b.txt']);
    expect(ids(index)).toContain('F /ws/a/b.txt');
  });

  it('supports several roots', () => {
    const index = new FileIndex();
    index.setRoot('/one', 'one', ['a.txt']);
    index.setRoot('/two', 'two', ['b.txt']);
    expect(index.entries().filter((e) => e.isRoot).map((e) => e.name)).toEqual(['one', 'two']);
    index.removeRoot('/one');
    expect(index.hasRoot('/one')).toBe(false);
    expect(ids(index)).toEqual(['D /two', 'F /two/b.txt']);
  });

  it('ignores operations on unknown roots', () => {
    const index = new FileIndex();
    index.addFile('/nope', 'a.txt');
    index.remove('/nope', 'a.txt');
    expect(index.entries()).toEqual([]);
  });
});
