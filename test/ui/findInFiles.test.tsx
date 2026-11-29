import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultFindState } from '../../src/shared/defaults';
import type { FindToHost, TextMatchView } from '../../src/shared/protocol';
import { countLabel, FindInFilesApp } from '../../webview-ui/findInFiles/App';
import { flush, hostSend, mockApi, rows } from './helpers';

const match = (file: string, line: number, text: string, ranges: [number, number][]): TextMatchView => ({
  file: `/ws/${file}`,
  fileName: file.split('/').pop()!,
  relPath: file,
  line,
  column: ranges[0][0] + 4,
  text,
  ranges,
  lineRanges: ranges.map(([s, e]) => [s + 4, e + 4]),
});

async function setup(initialQuery?: string, state = defaultFindState()) {
  const m = mockApi<FindToHost>();
  render(<FindInFilesApp api={m.api} searchDelay={150} previewDelay={50} />);
  await flush();
  await hostSend({ type: 'init', state, folders: [{ name: 'ws', path: '/ws' }, { name: 'other', path: '/other' }], initialQuery });
  const input = screen.getByLabelText('Search text') as HTMLInputElement;
  return { ...m, input };
}

async function type(input: HTMLInputElement, value: string) {
  fireEvent.input(input, { target: { value } });
  await flush(150);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Find in Files webview', () => {
  it('announces readiness on mount', async () => {
    const { of } = await setup();
    expect(of('ready')).toHaveLength(1);
  });

  it('fills the editor area', async () => {
    await setup();
    expect(screen.getByRole('dialog').classList.contains('full')).toBe(true);
  });

  it('prefills the initial query and searches immediately', async () => {
    const { input, last } = await setup('infras');
    expect(input.value).toBe('infras');
    await flush(150);
    expect(last('search').options.query).toBe('infras');
  });

  it('debounces typing into a single search', async () => {
    const { input, of } = await setup();
    fireEvent.input(input, { target: { value: 'i' } });
    await flush(50);
    fireEvent.input(input, { target: { value: 'in' } });
    await flush(50);
    fireEvent.input(input, { target: { value: 'inf' } });
    await flush(150);
    const searches = of('search').filter((s) => s.options.query);
    expect(searches.map((s) => s.options.query)).toEqual(['inf']);
  });

  it('toggles case / words / regex with buttons and Alt shortcuts', async () => {
    const { input, last } = await setup();
    await type(input, 'foo');
    fireEvent.click(screen.getByTitle('Match Case (Alt+C)'));
    await flush(150);
    expect(last('search').options.caseSensitive).toBe(true);
    fireEvent.keyDown(input, { key: 'w', altKey: true });
    fireEvent.keyDown(input, { key: 'x', altKey: true });
    await flush(150);
    expect(last('search').options).toMatchObject({ caseSensitive: true, wholeWord: true, regex: true });
    expect(screen.getByTitle('Regex (Alt+X)').getAttribute('aria-pressed')).toBe('true');
  });

  it('renders streamed results, ignores stale requests and shows counts', async () => {
    const { input, last } = await setup();
    await type(input, 'infra');
    const id = last('search').requestId;
    await hostSend({ type: 'results', requestId: id - 1, matches: [match('stale.txt', 1, 'stale', [[0, 1]])], reset: true, done: true, matchCount: 1, fileCount: 1, limitHit: false });
    expect(screen.queryByText('stale')).toBeNull();
    await hostSend({ type: 'results', requestId: id, matches: [match('a.yaml', 3, '- infra one', [[2, 7]])], reset: true, done: false, matchCount: 1, fileCount: 1, limitHit: false });
    await hostSend({ type: 'results', requestId: id, matches: [match('b.md', 9, 'infra two', [[0, 5]])], reset: false, done: false, matchCount: 2, fileCount: 2, limitHit: false });
    await hostSend({ type: 'results', requestId: id, matches: [], reset: false, done: true, matchCount: 2, fileCount: 2, limitHit: false });
    const rowEls = rows();
    expect(rowEls).toHaveLength(2);
    expect(rowEls[0].querySelector('mark.hl')?.textContent).toBe('infra');
    expect(rowEls[0].textContent).toContain('a.yaml 3');
    expect(screen.getByTestId('count').textContent).toBe('2 matches in 2 files');
  });

  it('navigates with the keyboard, requests previews and opens on Enter', async () => {
    const { input, last, of } = await setup();
    await type(input, 'x');
    const id = last('search').requestId;
    await hostSend({
      type: 'results', requestId: id, reset: true, done: true, matchCount: 3, fileCount: 2, limitHit: false,
      matches: [match('a.ts', 1, 'x1', [[0, 1]]), match('a.ts', 5, 'x2', [[0, 1]]), match('b.ts', 2, 'x3', [[0, 1]])],
    });
    await flush(50);
    expect(last('preview')).toMatchObject({ file: '/ws/a.ts', line: 1, ranges: [[4, 5]] });

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // clamps at the end
    await flush(50);
    expect(rows()[2].getAttribute('aria-selected')).toBe('true');
    expect(last('preview')).toMatchObject({ file: '/ws/b.ts', line: 2 });
    expect(of('preview')).toHaveLength(2); // intermediate selection debounced away

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(last('open')).toEqual({ type: 'open', file: '/ws/b.ts', line: 2, column: 4, length: 1 });
  });

  it('renders the preview with the focus line and match', async () => {
    const { input, last } = await setup();
    await type(input, 'needle');
    await hostSend({ type: 'results', requestId: last('search').requestId, reset: true, done: true, matchCount: 1, fileCount: 1, limitHit: false, matches: [match('a.ts', 2, 'needle', [[0, 6]])] });
    await flush(50);
    const req = last('preview');
    await hostSend({
      type: 'preview', requestId: req.requestId, file: '/ws/a.ts', fileName: 'a.ts', dir: '/ws', startLine: 1, focusLine: 2,
      focusRanges: [[4, 10]], lines: [[{ t: 'line one' }], [{ t: 'let ', c: '#f00' }, { t: 'needle = 1' }]],
    });
    const focus = document.querySelector('.focus-line')!;
    expect(focus.querySelector('.gutter')?.textContent).toBe('2');
    expect(focus.querySelector('.preview-match')?.textContent).toBe('needle');
    expect(document.querySelector('.preview-file')?.textContent).toBe('a.ts');
  });

  it('closes on Escape and opens the find window on Ctrl+Enter', async () => {
    const { input, last, of } = await setup();
    await type(input, 'q');
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true });
    expect(last('openInFindWindow')).toMatchObject({ options: { query: 'q' }, newTab: false });
    fireEvent.click(screen.getByLabelText('Open results in new tab', { exact: false }));
    fireEvent.click(screen.getByText('Open in Find Window'));
    expect(last('openInFindWindow').newTab).toBe(true);
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(of('close')).toHaveLength(1);
  });

  it('switches scopes', async () => {
    const { input, last } = await setup();
    await type(input, 'q');
    fireEvent.click(screen.getByText('Module'));
    await flush(150);
    expect(last('search').options.scope).toEqual({ kind: 'module', folder: '/ws' });
    fireEvent.change(screen.getByLabelText('Module'), { target: { value: '/other' } });
    await flush(150);
    expect(last('search').options.scope).toEqual({ kind: 'module', folder: '/other' });

    fireEvent.click(screen.getByText('Directory'));
    await flush(150);
    expect(last('search').options.scope).toEqual({ kind: 'directory', path: '/ws', recursive: true });
    fireEvent.click(screen.getByTitle('Recursive'));
    await flush(150);
    expect(last('search').options.scope).toMatchObject({ recursive: false });
    fireEvent.click(screen.getByTitle('Browse…'));
    expect(last('pickDirectory')).toBeTruthy();
    await hostSend({ type: 'directoryPicked', path: '/picked' });
    await flush(150);
    expect(last('search').options.scope).toEqual({ kind: 'directory', path: '/picked', recursive: false });

    fireEvent.click(screen.getByText('Scope'));
    await flush(150);
    expect(last('search').options.scope).toEqual({ kind: 'scope', which: 'openFiles' });
    fireEvent.change(screen.getByLabelText('Scope'), { target: { value: 'currentFile' } });
    await flush(150);
    expect(last('search').options.scope).toEqual({ kind: 'scope', which: 'currentFile' });
  });

  it('applies the file mask only when enabled', async () => {
    const { input, last } = await setup();
    await type(input, 'q');
    expect(last('search').options.mask).toBeNull();
    fireEvent.click(screen.getByLabelText('File mask'));
    await flush(150);
    expect(last('search').options.mask).toBe('*.ts');
    fireEvent.change(screen.getByLabelText('File mask pattern'), { target: { value: '*.py' } });
    await flush(150);
    expect(last('search').options.mask).toBe('*.py');
    await flush(300);
    expect(last('state').state.maskHistory[0]).toBe('*.py');
  });

  it('keeps an emptied file mask enabled and editable', async () => {
    const { input, last } = await setup();
    await type(input, 'q');
    fireEvent.click(screen.getByLabelText('File mask'));
    const mask = screen.getByLabelText('File mask pattern') as HTMLInputElement;
    fireEvent.change(mask, { target: { value: '' } });
    await flush(150);
    expect(last('search').options.mask).toBe('');
    expect(mask.disabled).toBe(false);
    expect((screen.getByLabelText('File mask') as HTMLInputElement).checked).toBe(true);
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

  it('leaves arrow keys and Enter to selects and buttons', async () => {
    const { input, last, of } = await setup();
    await type(input, 'x');
    await hostSend({
      type: 'results', requestId: last('search').requestId, reset: true, done: true, matchCount: 2, fileCount: 1, limitHit: false,
      matches: [match('a.ts', 1, 'x1', [[0, 1]]), match('a.ts', 5, 'x2', [[0, 1]])],
    });
    fireEvent.click(screen.getByText('Module'));
    await flush(150);
    fireEvent.keyDown(screen.getByLabelText('Module'), { key: 'ArrowDown' });
    expect(rows()[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(screen.getByTitle('Pin Window'), { key: 'Enter' });
    expect(of('open')).toHaveLength(0);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(rows()[1].getAttribute('aria-selected')).toBe('true');
  });

  it('re-requests the preview when only the highlight ranges change', async () => {
    const { input, last, of } = await setup();
    await type(input, 'alpha');
    await hostSend({ type: 'results', requestId: last('search').requestId, reset: true, done: true, matchCount: 1, fileCount: 1, limitHit: false, matches: [match('a.ts', 1, 'alpha beta', [[0, 5]])] });
    await flush(50);
    await type(input, 'beta');
    await hostSend({ type: 'results', requestId: last('search').requestId, reset: true, done: true, matchCount: 1, fileCount: 1, limitHit: false, matches: [match('a.ts', 1, 'alpha beta', [[6, 10]])] });
    await flush(50);
    expect(of('preview')).toHaveLength(2);
    expect(last('preview').ranges).toEqual([[10, 14]]);
  });

  it('opens the previewed file on double-click even before the next preview arrives', async () => {
    const { input, last } = await setup();
    await type(input, 'x');
    await hostSend({
      type: 'results', requestId: last('search').requestId, reset: true, done: true, matchCount: 2, fileCount: 2, limitHit: false,
      matches: [match('a.ts', 1, 'x1', [[0, 1]]), match('b.ts', 7, 'x2', [[0, 1]])],
    });
    await flush(50);
    await hostSend({ type: 'preview', requestId: last('preview').requestId, file: '/ws/a.ts', fileName: 'a.ts', dir: '/ws', startLine: 1, focusLine: 1, focusRanges: [[4, 5]], lines: [[{ t: 'x1' }], [{ t: 'two' }]] });
    fireEvent.keyDown(input, { key: 'ArrowDown' }); // select b.ts; its preview has not arrived yet
    fireEvent.dblClick(document.querySelector('.code-line[data-line="2"]')!);
    expect(last('open')).toEqual({ type: 'open', file: '/ws/a.ts', line: 2, column: 0, length: 0 });
  });

  it('shows ripgrep errors', async () => {
    const { input, last } = await setup();
    await type(input, '(');
    await hostSend({ type: 'results', requestId: last('search').requestId, matches: [], reset: true, done: true, matchCount: 0, fileCount: 0, limitHit: false, error: 'Invalid regex: unclosed group' });
    expect(screen.getByRole('alert').textContent).toContain('unclosed group');
  });

  it('switches to a multi-line input', async () => {
    const { input } = await setup();
    fireEvent.click(screen.getByTitle('New Line (multi-line search)'));
    await flush();
    expect(screen.getByLabelText('Search text').tagName).toBe('TEXTAREA');
    void input;
  });

  describe('results / preview splitter', () => {
    const splitter = () => screen.getByRole('separator', { name: 'Resize preview' });
    const resultsBasis = () => (screen.getByRole('listbox', { name: 'Results' }) as HTMLElement).style.flexBasis;
    /** Give the results + preview area a 500px height starting at y = 100. */
    const sizeBody = () => {
      const body = document.querySelector('.fif-body') as HTMLElement;
      body.getBoundingClientRect = () => ({ top: 100, height: 500, bottom: 600, left: 0, right: 800, width: 800, x: 0, y: 100, toJSON() {} }) as DOMRect;
    };

    it('starts at the default split', async () => {
      await setup();
      expect(resultsBasis()).toBe('40%');
      expect(splitter().getAttribute('aria-valuenow')).toBe('40');
    });

    it('restores the saved split', async () => {
      await setup(undefined, { ...defaultFindState(), splitRatio: 0.25 });
      expect(resultsBasis()).toBe('25%');
    });

    it('clamps an invalid saved split', async () => {
      await setup(undefined, { ...defaultFindState(), splitRatio: 5 });
      expect(resultsBasis()).toBe('90%');
    });

    it('resizes the preview by dragging and persists the split', async () => {
      const { last } = await setup();
      sizeBody();
      fireEvent.mouseDown(splitter(), { button: 0, clientY: 300 });
      expect(splitter().classList.contains('dragging')).toBe(true);
      fireEvent.mouseMove(window, { clientY: 200, buttons: 1 });
      expect(resultsBasis()).toBe('20%');
      fireEvent.mouseUp(window, { clientY: 200 });
      expect(splitter().classList.contains('dragging')).toBe(false);
      // Movement after release does nothing.
      fireEvent.mouseMove(window, { clientY: 500, buttons: 1 });
      expect(resultsBasis()).toBe('20%');
      await flush(300);
      expect(last('state').state.splitRatio).toBeCloseTo(0.2);
    });

    it('clamps dragging to the bounds', async () => {
      await setup();
      sizeBody();
      fireEvent.mouseDown(splitter(), { button: 0, clientY: 300 });
      fireEvent.mouseMove(window, { clientY: 0, buttons: 1 });
      expect(resultsBasis()).toBe('10%');
      fireEvent.mouseMove(window, { clientY: 10_000, buttons: 1 });
      expect(resultsBasis()).toBe('90%');
    });

    it('ends the drag when the button was released outside the webview', async () => {
      await setup();
      sizeBody();
      fireEvent.mouseDown(splitter(), { button: 0, clientY: 300 });
      fireEvent.mouseMove(window, { clientY: 350, buttons: 0 });
      expect(resultsBasis()).toBe('40%');
      expect(splitter().classList.contains('dragging')).toBe(false);
    });

    it('resizes with the keyboard without moving the selection', async () => {
      const { input, last } = await setup();
      await type(input, 'q');
      await hostSend({
        type: 'results',
        requestId: last('search').requestId,
        matches: [match('a.ts', 1, 'q one', [[0, 1]]), match('b.ts', 2, 'q two', [[0, 1]])],
        reset: true,
        done: true,
        matchCount: 2,
        fileCount: 2,
        limitHit: false,
      });
      fireEvent.keyDown(splitter(), { key: 'ArrowDown' });
      expect(resultsBasis()).toBe('45%');
      fireEvent.keyDown(splitter(), { key: 'ArrowUp' });
      fireEvent.keyDown(splitter(), { key: 'ArrowUp' });
      expect(resultsBasis()).toBe('35%');
      fireEvent.keyDown(splitter(), { key: 'Home' });
      expect(resultsBasis()).toBe('10%');
      fireEvent.keyDown(splitter(), { key: 'End' });
      expect(resultsBasis()).toBe('90%');
      expect(rows()[0].classList.contains('selected')).toBe(true);
    });

    it('resets the split on double-click', async () => {
      await setup(undefined, { ...defaultFindState(), splitRatio: 0.7 });
      fireEvent.dblClick(splitter());
      expect(resultsBasis()).toBe('40%');
    });
  });

  it('reports focus loss and persists state', async () => {
    const { input, of, last } = await setup();
    fireEvent.blur(window);
    expect(of('focusLost')).toHaveLength(1);
    fireEvent.focus(window);
    expect(of('focusRegained')).toHaveLength(1);
    fireEvent.click(screen.getByTitle('Pin Window'));
    await type(input, 'abc');
    await flush(300);
    expect(last('state').state).toMatchObject({ pinned: true, options: { query: 'abc' } });
  });
});

describe('countLabel', () => {
  const s = { matchCount: 0, fileCount: 0, done: false, limitHit: false };
  it('formats states', () => {
    expect(countLabel(s, '')).toBe('');
    expect(countLabel(s, 'q')).toBe('Searching…');
    expect(countLabel({ ...s, done: true }, 'q')).toBe('No matches');
    expect(countLabel({ ...s, done: true, matchCount: 1, fileCount: 1 }, 'q')).toBe('1 match in 1 file');
    expect(countLabel({ ...s, done: true, matchCount: 2000, fileCount: 40, limitHit: true }, 'q')).toBe('2000+ matches in 40 files');
  });
});
