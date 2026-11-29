import { useEffect, useRef, useState } from 'preact/hooks';
import { defaultSearchEverywhereState } from '../../src/shared/defaults';
import { truncateMiddle } from '../../src/shared/pathFormat';
import type { FontFaceView, IconView, SearchEverywhereState, SearchItemView, SeToHost, SeToWebview } from '../../src/shared/protocol';
import { Highlighted } from '../shared/Highlighted';
import { scrollIntoViewIfNeeded, useFocusLoss, useHostMessages } from '../shared/hooks';
import { ChevronDown, FileIcon, FolderIcon, PinIcon, RootFolderIcon, SearchIcon, SplitIcon } from '../shared/icons';
import { ResizeHandles } from '../shared/ResizeHandles';
import type { VsCodeApi } from '../shared/vscode';

export interface SearchEverywhereAppProps {
  api: VsCodeApi<SeToHost>;
  searchDelay?: number;
  /** Approximate characters available for the directory column. Default: derived from the popup width. */
  dirBudget?: number;
}

const PAGE = 10;
/** Rough width of a result-row character, and the row width taken by icon, folder name and split button. */
const CHAR_PX = 7;
const ROW_CHROME_PX = 200;

export function fontFaceCss(fonts: FontFaceView[]): string {
  return fonts
    .map(
      (f) =>
        `@font-face{font-family:"${f.family}";src:url("${f.src}")${f.format ? ` format("${f.format}")` : ''};` +
        `font-weight:${f.weight ?? 'normal'};font-style:${f.style ?? 'normal'};font-display:block;}`,
    )
    .join('\n');
}

export function ItemIcon({ icon }: { icon: IconView }) {
  switch (icon.kind) {
    case 'svg':
      return <img class="item-icon" src={icon.src} alt="" data-icon="svg" />;
    case 'font':
      return (
        <span
          class="item-icon font-icon"
          data-icon="font"
          style={{ fontFamily: `"${icon.fontFamily}"`, color: icon.color, fontSize: icon.size }}
        >
          {icon.char}
        </span>
      );
    default:
      return (
        <span class="item-icon" data-icon={icon.name}>
          {icon.name === 'root-folder' ? <RootFolderIcon /> : icon.name === 'folder' ? <FolderIcon /> : <FileIcon />}
        </span>
      );
  }
}

export function SearchEverywhereApp({ api, searchDelay = 40, dirBudget: fixedDirBudget }: SearchEverywhereAppProps) {
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<SearchEverywhereState>(defaultSearchEverywhereState);
  const [fonts, setFonts] = useState<FontFaceView[]>([]);
  const [items, setItems] = useState<SearchItemView[]>([]);
  const [indexing, setIndexing] = useState(false);
  const [selected, setSelected] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const searchId = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [dialogWidth, setDialogWidth] = useState(720);
  const lastPinned = useRef<boolean | undefined>(undefined);

  const focusInput = () => {
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  useHostMessages<SeToWebview>((msg) => {
    switch (msg.type) {
      case 'init':
        setState({ ...defaultSearchEverywhereState(), ...msg.state });
        setFonts(msg.fonts);
        setReady(true);
        setTimeout(focusInput, 0);
        return;
      case 'results':
        if (msg.requestId !== searchId.current) return;
        setItems(msg.items);
        setIndexing(msg.indexing);
        setLoaded(!msg.indexing);
        setSelected(0);
        return;
      case 'reopen':
        // Pressing the shortcut again moves to the next item, like IntelliJ.
        setSelected((s) => (items.length ? (s + 1) % items.length : 0));
        inputRef.current?.focus();
        return;
    }
  });
  useFocusLoss(
    () => api.postMessage({ type: 'focusLost' }),
    () => api.postMessage({ type: 'focusRegained' }),
  );
  useEffect(() => api.postMessage({ type: 'ready' }), []);

  useEffect(() => {
    if (!ready) return;
    const id = ++searchId.current;
    const timer = setTimeout(
      () => api.postMessage({ type: 'search', requestId: id, query: state.query, everywhere: state.everywhere }),
      state.query ? searchDelay : 0,
    );
    return () => clearTimeout(timer);
  }, [ready, state.query, state.everywhere]);

  useEffect(() => {
    if (!ready) return;
    // A pin change is sent at once: the host must know before a focus-loss close fires.
    const pinChanged = lastPinned.current !== undefined && lastPinned.current !== state.pinned;
    lastPinned.current = state.pinned;
    if (pinChanged) {
      api.postMessage({ type: 'state', state });
      return;
    }
    const timer = setTimeout(() => api.postMessage({ type: 'state', state }), 300);
    return () => clearTimeout(timer);
  }, [ready, state.query, state.everywhere, state.pinned, state.size]);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setDialogWidth(el.getBoundingClientRect().width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const dirBudget = fixedDirBudget ?? Math.max(40, Math.floor((dialogWidth - ROW_CHROME_PX) / CHAR_PX));

  useEffect(() => scrollIntoViewIfNeeded(listRef.current, '.row.selected'), [selected, items]);

  const open = (item: SearchItemView | undefined, split: boolean) => {
    if (!item) return;
    api.postMessage({ type: 'open', id: item.id, isFolder: item.isFolder, split, query: state.query });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const n = items.length;
    // Selects and buttons (scope, pin, split, …) keep their native keys; Escape still closes.
    const target = e.target as HTMLElement | null;
    if (e.key !== 'Escape' && target && target !== inputRef.current && ['SELECT', 'BUTTON', 'INPUT'].includes(target.tagName)) return;
    switch (e.key) {
      case 'Escape':
        e.preventDefault();
        api.postMessage({ type: 'close' });
        return;
      case 'ArrowDown':
        e.preventDefault();
        if (n) setSelected((s) => (s + 1) % n);
        return;
      case 'ArrowUp':
        e.preventDefault();
        if (n) setSelected((s) => (s - 1 + n) % n);
        return;
      case 'PageDown':
        e.preventDefault();
        if (n) setSelected((s) => Math.min(n - 1, s + PAGE));
        return;
      case 'PageUp':
        e.preventDefault();
        if (n) setSelected((s) => Math.max(0, s - PAGE));
        return;
      case 'Enter':
        e.preventDefault();
        open(items[selected], e.shiftKey);
        return;
    }
  };

  const current = items[selected];

  return (
    <div class="backdrop" onMouseDown={(e) => e.target === e.currentTarget && api.postMessage({ type: 'close' })}>
      {fonts.length ? <style>{fontFaceCss(fonts)}</style> : null}
      <div
        ref={dialogRef}
        class={state.size ? 'dialog se' : 'dialog se full'}
        role="dialog"
        aria-label="Search Everywhere"
        style={state.size ? { width: `${state.size.width}px`, height: `${state.size.height}px` } : undefined}
        onKeyDown={onKeyDown}
      >
        <header class="se-header">
          <div class="tabs" role="tablist">
            <button class="tab" role="tab" aria-selected="true">
              Files
            </button>
          </div>
          <span class="spacer" />
          <label class="select-wrap scope-select">
            <select
              aria-label="Search scope"
              value={state.everywhere ? 'all' : 'project'}
              onChange={(e) => setState((s) => ({ ...s, everywhere: (e.target as HTMLSelectElement).value === 'all' }))}
            >
              <option value="project">Project Files</option>
              <option value="all">All Places</option>
            </select>
            <ChevronDown />
          </label>
          <button
            class="icon-button"
            title="Pin Window"
            aria-pressed={state.pinned}
            onClick={() => setState((s) => ({ ...s, pinned: !s.pinned }))}
          >
            <PinIcon />
          </button>
        </header>
        <div class="search-field">
          <span class="search-icon">
            <SearchIcon />
          </span>
          <input
            ref={inputRef}
            type="text"
            aria-label="Search files"
            spellcheck={false}
            value={state.query}
            onInput={(e) => setState((s) => ({ ...s, query: (e.target as HTMLInputElement).value }))}
          />
        </div>
        <div class="list se-results" ref={listRef} role="listbox" aria-label="Files">
          {items.map((item, i) => {
            const dir = truncateMiddle(item.dir, Math.max(12, dirBudget - item.name.length));
            const dirRanges = dir === item.dir ? item.dirRanges : [];
            return (
              <div
                key={item.id}
                class={i === selected ? 'row selected' : 'row'}
                role="option"
                aria-selected={i === selected}
                data-folder={item.isFolder}
                onMouseDown={(e) => (e.preventDefault(), setSelected(i))}
                onClick={(e) => open(item, e.shiftKey)}
              >
                <ItemIcon icon={item.icon} />
                <Highlighted className="item-name" text={item.name} ranges={item.nameRanges} />
                <Highlighted className="muted ellipsis item-dir" text={dir} ranges={dirRanges} />
                <span class="spacer" />
                <span class="muted item-folder">{item.folderName}</span>
                <button
                  class="icon-button split-button"
                  title="Open In Right Split (Shift+Enter)"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => (e.stopPropagation(), open(item, true))}
                >
                  <SplitIcon />
                </button>
              </div>
            );
          })}
          {indexing ? <div class="empty">Indexing…</div> : null}
          {!indexing && loaded && !items.length ? (
            <div class="empty">{state.query ? 'Nothing found' : 'Type to search files and folders'}</div>
          ) : null}
        </div>
        <footer class="se-footer">
          <span class="muted ellipsis footer-path">{current?.absPath ?? ''}</span>
          <span class="spacer" />
          {current && !current.isFolder ? (
            <button class="link" onClick={() => open(current, true)}>
              Open In Right Split
            </button>
          ) : null}
        </footer>
        <ResizeHandles
          target={dialogRef}
          onResize={(size) => setState((s) => ({ ...s, size }))}
          onReset={() => setState((s) => ({ ...s, size: null }))}
        />
      </div>
    </div>
  );
}
