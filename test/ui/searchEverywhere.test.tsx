import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SearchEverywhereState, SearchItemView, SeToHost } from '../../src/shared/protocol';
import { fontFaceCss, SearchEverywhereApp } from '../../webview-ui/searchEverywhere/App';
import { flush, hostSend, mockApi, rows } from './helpers';

const item = (id: string, opts: Partial<SearchItemView> = {}): SearchItemView => {
  const slash = id.lastIndexOf('/');
  return {
    id: `/ws/${id}`,
    name: id.slice(slash + 1),
    dir: slash === -1 ? '' : id.slice(0, slash),
    absPath: `/ws/${id}`,
    isFolder: false,
    folderName: 'ws',
    nameRanges: [],
    dirRanges: [],
    icon: { kind: 'codicon', name: 'file' },
    ...opts,
  };
};

async function setup(state: Partial<SearchEverywhereState> = { query: '', everywhere: false, pinned: false }) {
  const m = mockApi<SeToHost>();
  render(<SearchEverywhereApp api={m.api} searchDelay={40} dirBudget={40} />);
  await flush();
  await hostSend({ type: 'init', state, fonts: [] });
  const input = screen.getByLabelText('Search files') as HTMLInputElement;
  return { ...m, input };
}

async function results(requestId: number, items: SearchItemView[], indexing = false) {
  await hostSend({ type: 'results', requestId, items, indexing });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Search Everywhere webview', () => {
  it('requests recent files on open and restores the last query', async () => {
    const { last, input } = await setup({ query: 'infra', everywhere: false, pinned: false });
    await flush(40);
    expect(input.value).toBe('infra');
    expect(last('search')).toMatchObject({ query: 'infra', everywhere: false });
  });

  it('searches as you type and renders highlighted results', async () => {
    const { input, last } = await setup();
    fireEvent.input(input, { target: { value: 'infra' } });
    await flush(40);
    const req = last('search');
    expect(req.query).toBe('infra');
    await results(req.requestId, [
      item('infra-management', { isFolder: true, nameRanges: [[0, 5]], icon: { kind: 'codicon', name: 'root-folder' }, dir: '/ws/infra-management' }),
      item('home/infrastructure/system/monitoring-system/base/dashboards/infrastructure.yaml', { nameRanges: [[0, 5]] }),
    ]);
    const rowEls = rows();
    expect(rowEls).toHaveLength(2);
    expect(rowEls[0].querySelector('.item-name mark')?.textContent).toBe('infra');
    expect(rowEls[0].querySelector('[data-icon="root-folder"]')).not.toBeNull();
    // Long directories are middle-truncated.
    expect(rowEls[1].querySelector('.item-dir')?.textContent).toContain('/.../');
    expect(rowEls[1].querySelector('[data-icon="file"]')).not.toBeNull();
    expect(document.querySelector('.footer-path')?.textContent).toBe('/ws/infra-management');
  });

  it('ignores stale responses', async () => {
    const { input, last } = await setup();
    fireEvent.input(input, { target: { value: 'a' } });
    await flush(40);
    const first = last('search').requestId;
    fireEvent.input(input, { target: { value: 'ab' } });
    await flush(40);
    await results(first, [item('stale.txt')]);
    expect(rows()).toHaveLength(0);
    await results(last('search').requestId, [item('ab.txt')]);
    expect(rows()).toHaveLength(1);
  });

  it('navigates with wrap-around and opens files / folders', async () => {
    const { input, last } = await setup();
    fireEvent.input(input, { target: { value: 'x' } });
    await flush(40);
    await results(last('search').requestId, [item('a.ts'), item('dir', { isFolder: true }), item('c.ts')]);
    fireEvent.keyDown(input, { key: 'ArrowUp' }); // wraps to last
    expect(rows()[2].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // wraps to first
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(last('open')).toEqual({ type: 'open', id: '/ws/dir', isFolder: true, split: false, query: 'x' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(last('open')).toMatchObject({ id: '/ws/c.ts', isFolder: false, split: true });
  });

  it('opens on click and via the split button / footer link', async () => {
    const { input, last } = await setup();
    fireEvent.input(input, { target: { value: 'x' } });
    await flush(40);
    await results(last('search').requestId, [item('a.ts'), item('b.ts')]);
    const rowEls = rows();
    fireEvent.click(rowEls[1]);
    expect(last('open')).toMatchObject({ id: '/ws/b.ts', split: false });
    fireEvent.click(rowEls[0].querySelector('.split-button')!);
    expect(last('open')).toMatchObject({ id: '/ws/a.ts', split: true });
    fireEvent.click(screen.getByText('Open In Right Split'));
    expect(last('open')).toMatchObject({ split: true });
  });

  it('selects the next item when the shortcut is pressed again', async () => {
    const { input, last } = await setup();
    fireEvent.input(input, { target: { value: 'x' } });
    await flush(40);
    await results(last('search').requestId, [item('a.ts'), item('b.ts')]);
    await hostSend({ type: 'reopen' });
    expect(rows()[1].getAttribute('aria-selected')).toBe('true');
  });

  it('switches between Project Files and All Places', async () => {
    const { last } = await setup();
    fireEvent.change(screen.getByLabelText('Search scope'), { target: { value: 'all' } });
    await flush(40);
    expect(last('search').everywhere).toBe(true);
    await flush(300);
    expect(last('state').state.everywhere).toBe(true);
  });

  it('shows indexing and empty states', async () => {
    const { input, last } = await setup();
    fireEvent.input(input, { target: { value: 'zzz' } });
    await flush(40);
    await results(last('search').requestId, [], true);
    expect(screen.getByText('Indexing…')).toBeTruthy();
    await results(last('search').requestId, []);
    expect(screen.getByText('Nothing found')).toBeTruthy();
  });

  it('renders svg and font icons', async () => {
    const { input, last } = await setup();
    await hostSend({ type: 'init', state: { query: '', everywhere: false, pinned: false }, fonts: [{ family: 'iconfont-seti', src: 'https://x/seti.woff', format: 'woff' }] });
    fireEvent.input(input, { target: { value: 'x' } });
    await flush(40);
    await results(last('search').requestId, [
      item('a.svgicon', { icon: { kind: 'svg', src: 'https://x/ts.svg' } }),
      item('b.fonticon', { icon: { kind: 'font', char: '', fontFamily: 'iconfont-seti', color: '#a074c4' } }),
    ]);
    expect((document.querySelector('img[data-icon="svg"]') as HTMLImageElement).src).toBe('https://x/ts.svg');
    const font = document.querySelector('[data-icon="font"]') as HTMLElement;
    expect(font.textContent).toBe('');
    expect(font.style.fontFamily).toContain('iconfont-seti');
    expect(document.querySelector('style')?.textContent).toContain('@font-face');
  });

  it('lets a focused split button handle Enter natively', async () => {
    const { input, last, of } = await setup();
    fireEvent.input(input, { target: { value: 'x' } });
    await flush(40);
    await results(last('search').requestId, [item('a.ts'), item('b.ts')]);
    const split = document.querySelector('.split-button') as HTMLButtonElement;
    fireEvent.keyDown(split, { key: 'Enter' });
    fireEvent.keyDown(split, { key: 'ArrowDown' });
    expect(of('open')).toHaveLength(0);
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(split, { key: 'Escape' });
    expect(of('close')).toHaveLength(1);
  });

  it('sends a pin change immediately, without the persistence delay', async () => {
    const { of } = await setup();
    await flush(300);
    const before = of('state').length;
    fireEvent.click(screen.getByTitle('Pin Window'));
    await flush();
    expect(of('state')).toHaveLength(before + 1);
    expect(of('state')[before].state.pinned).toBe(true);
  });

  describe('resizing', () => {
    const dialog = () => screen.getByRole('dialog') as HTMLElement;
    const handle = (edge: string) => document.querySelector(`[data-edge="${edge}"]`) as HTMLElement;
    const setRect = (width: number, height: number) =>
      vi.spyOn(dialog(), 'getBoundingClientRect').mockReturnValue({ top: 100, left: 0, width, height } as DOMRect);

    beforeEach(() => {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1600 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
    });

    it('fills the editor area without a saved size', async () => {
      await setup();
      expect(dialog().style.width).toBe('');
      expect(dialog().classList.contains('full')).toBe(true);
    });

    it('drags the right edge (both sides grow) and the bottom-right corner, and persists the size', async () => {
      const { last } = await setup();
      setRect(1000, 500);
      fireEvent.pointerDown(handle('e'), { button: 0, pointerId: 1, clientX: 1300, clientY: 300 });
      fireEvent.pointerMove(handle('e'), { pointerId: 1, clientX: 1250, clientY: 400 });
      expect(dialog().style.width).toBe('900px');
      expect(dialog().style.height).toBe('500px');
      fireEvent.pointerUp(handle('e'), { pointerId: 1 });
      fireEvent.pointerMove(handle('e'), { pointerId: 1, clientX: 0, clientY: 0 });
      expect(dialog().style.width).toBe('900px');

      setRect(900, 500);
      fireEvent.pointerDown(handle('se'), { button: 0, pointerId: 2, clientX: 1250, clientY: 600 });
      fireEvent.pointerMove(handle('se'), { pointerId: 2, clientX: 1260, clientY: 650 });
      fireEvent.pointerUp(handle('se'), { pointerId: 2 });
      await flush(300);
      expect(last('state').state.size).toEqual({ width: 920, height: 550 });
    });

    it('clamps to the minimum size and to the viewport', async () => {
      await setup();
      setRect(1000, 500);
      fireEvent.pointerDown(handle('w'), { button: 0, pointerId: 1, clientX: 300, clientY: 300 });
      fireEvent.pointerMove(handle('w'), { pointerId: 1, clientX: 900, clientY: 300 });
      expect(dialog().style.width).toBe('400px');
      fireEvent.pointerMove(handle('w'), { pointerId: 1, clientX: -900, clientY: 300 });
      expect(dialog().style.width).toBe('1600px');
      fireEvent.pointerUp(handle('w'), { pointerId: 1 });
      fireEvent.pointerDown(handle('s'), { button: 0, pointerId: 2, clientX: 300, clientY: 600 });
      fireEvent.pointerMove(handle('s'), { pointerId: 2, clientX: 300, clientY: 5000 });
      expect(dialog().style.height).toBe('900px');
    });

    it('restores a saved size, resizes with the arrow keys and resets on double-click', async () => {
      const { last, of } = await setup({ query: '', everywhere: false, pinned: false, size: { width: 800, height: 400 } });
      expect(dialog().style.width).toBe('800px');
      expect(dialog().classList.contains('full')).toBe(false);
      setRect(800, 400);
      const grip = screen.getByLabelText('Resize popup');
      fireEvent.keyDown(grip, { key: 'ArrowRight' });
      expect(dialog().style.width).toBe('820px');
      fireEvent.keyDown(grip, { key: 'ArrowDown', shiftKey: true });
      expect(dialog().style.height).toBe('500px');
      fireEvent.dblClick(grip);
      expect(dialog().style.width).toBe('');
      await flush(300);
      expect(last('state').state.size).toBeNull();
      expect(of('close')).toHaveLength(0);
    });
  });

  it('closes on Escape and reports focus loss', async () => {
    const { input, of } = await setup();
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.blur(window);
    expect(of('close')).toHaveLength(1);
    expect(of('focusLost')).toHaveLength(1);
    fireEvent.focus(window);
    expect(of('focusRegained')).toHaveLength(1);
  });
});

describe('fontFaceCss', () => {
  it('builds @font-face rules', () => {
    expect(fontFaceCss([{ family: 'f', src: 'u', format: 'woff', weight: 'bold' }])).toBe(
      '@font-face{font-family:"f";src:url("u") format("woff");font-weight:bold;font-style:normal;font-display:block;}',
    );
  });
});
