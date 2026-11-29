import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { clampSplitRatio, DEFAULT_SPLIT_RATIO, defaultFindState, MAX_SPLIT_RATIO, MIN_SPLIT_RATIO, pushHistory } from '../../src/shared/defaults';
import type {
  FindOptions,
  FindScope,
  FindToHost,
  FindToWebview,
  FindUiState,
  PreviewPayload,
  TextMatchView,
  WorkspaceFolderView,
} from '../../src/shared/protocol';
import { Highlighted } from '../shared/Highlighted';
import { scrollIntoViewIfNeeded, useFocusLoss, useHostMessages } from '../shared/hooks';
import { ChevronDown, CloseIcon, NewlineIcon, PinIcon, RecursiveIcon, SearchIcon } from '../shared/icons';
import type { VsCodeApi } from '../shared/vscode';
import { Preview } from './Preview';

export interface FindInFilesAppProps {
  api: VsCodeApi<FindToHost>;
  /** Debounce before a search is sent (ms). */
  searchDelay?: number;
  /** Debounce before a preview is requested (ms). */
  previewDelay?: number;
}

interface Summary {
  matchCount: number;
  fileCount: number;
  done: boolean;
  limitHit: boolean;
  error?: string;
}

const EMPTY_SUMMARY: Summary = { matchCount: 0, fileCount: 0, done: true, limitHit: false };
const PAGE = 10;
/** Splitter keyboard step (fraction of the results + preview area). */
const SPLIT_STEP = 0.05;

type ScopeKind = FindScope['kind'];

export function countLabel(s: Summary, query: string): string {
  if (!query) return '';
  if (s.error) return '';
  if (!s.done && s.matchCount === 0) return 'Searching…';
  if (s.done && s.matchCount === 0) return 'No matches';
  const matches = `${s.matchCount}${s.limitHit ? '+' : ''} ${s.matchCount === 1 ? 'match' : 'matches'}`;
  return `${matches} in ${s.fileCount} ${s.fileCount === 1 ? 'file' : 'files'}`;
}

export function FindInFilesApp({ api, searchDelay = 150, previewDelay = 60 }: FindInFilesAppProps) {
  const [ready, setReady] = useState(false);
  const [ui, setUi] = useState<FindUiState>(defaultFindState);
  const [maskText, setMaskText] = useState('*.ts');
  const [folders, setFolders] = useState<WorkspaceFolderView[]>([]);
  const [results, setResults] = useState<TextMatchView[]>([]);
  const [summary, setSummary] = useState<Summary>(EMPTY_SUMMARY);
  const [selected, setSelected] = useState(0);
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const searchId = useRef(0);
  const previewId = useRef(0);
  const lastPinned = useRef<boolean | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const options = ui.options;
  const setOptions = (patch: Partial<FindOptions>) => setUi((u) => ({ ...u, options: { ...u.options, ...patch } }));
  const focusInput = (select = true) => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    if (select) el.select();
  };

  useHostMessages<FindToWebview>((msg) => {
    switch (msg.type) {
      case 'init': {
        const state = { ...defaultFindState(), ...msg.state };
        state.splitRatio = clampSplitRatio(state.splitRatio);
        if (msg.initialQuery) state.options = { ...state.options, query: msg.initialQuery };
        setUi(state);
        setMaskText(state.options.mask ?? state.maskHistory[0] ?? '*.ts');
        setFolders(msg.folders);
        setReady(true);
        setTimeout(() => focusInput(), 0);
        return;
      }
      case 'results':
        if (msg.requestId !== searchId.current) return;
        if (msg.reset) {
          setResults(msg.matches);
          setSelected(0);
        } else if (msg.matches.length) {
          setResults((r) => [...r, ...msg.matches]);
        }
        setSummary({ matchCount: msg.matchCount, fileCount: msg.fileCount, done: msg.done, limitHit: msg.limitHit, error: msg.error });
        return;
      case 'preview':
        if (msg.requestId !== previewId.current) return;
        setPreview(msg);
        return;
      case 'directoryPicked':
        setUi((u) => ({
          ...u,
          directoryHistory: pushHistory(u.directoryHistory, msg.path),
          options: { ...u.options, scope: { kind: 'directory', path: msg.path, recursive: scopeRecursive(u.options.scope) } },
        }));
        setTimeout(() => focusInput(false), 0);
        return;
      case 'reopen':
        if (msg.initialQuery) setOptions({ query: msg.initialQuery });
        setTimeout(() => focusInput(), 0);
        return;
    }
  });

  useFocusLoss(
    () => api.postMessage({ type: 'focusLost' }),
    () => api.postMessage({ type: 'focusRegained' }),
  );
  // Announce readiness only once the message listener above is attached.
  useEffect(() => api.postMessage({ type: 'ready' }), []);

  // Search whenever the effective options change.
  const optionsKey = JSON.stringify(options);
  useEffect(() => {
    if (!ready) return;
    const id = ++searchId.current;
    if (!options.query) {
      setResults([]);
      setSummary(EMPTY_SUMMARY);
      setPreview(null);
    } else {
      setSummary((s) => ({ ...s, done: false, error: undefined }));
    }
    const timer = setTimeout(() => api.postMessage({ type: 'search', requestId: id, options }), options.query ? searchDelay : 0);
    return () => clearTimeout(timer);
  }, [ready, optionsKey]);

  // Persist UI state. A pin change is sent at once: the host must know before a focus-loss close fires.
  const stateKey = JSON.stringify(ui);
  useEffect(() => {
    if (!ready) return;
    const pinChanged = lastPinned.current !== undefined && lastPinned.current !== ui.pinned;
    lastPinned.current = ui.pinned;
    if (pinChanged) {
      api.postMessage({ type: 'state', state: ui });
      return;
    }
    const timer = setTimeout(() => api.postMessage({ type: 'state', state: ui }), 300);
    return () => clearTimeout(timer);
  }, [ready, stateKey]);

  // Preview the selected match.
  const current = results[selected];
  const currentKey = current ? `${current.file}:${current.line}:${JSON.stringify(current.lineRanges)}` : '';
  useEffect(() => {
    if (!current) return;
    const id = ++previewId.current;
    const timer = setTimeout(
      () => api.postMessage({ type: 'preview', requestId: id, file: current.file, line: current.line, ranges: current.lineRanges, column: current.column }),
      previewDelay,
    );
    return () => clearTimeout(timer);
  }, [currentKey]);

  useEffect(() => scrollIntoViewIfNeeded(listRef.current, '.row.selected'), [selected]);

  const openMatch = (m: TextMatchView | undefined, line?: number) => {
    if (!m) return;
    const sameLine = line === undefined || line === m.line;
    const length = sameLine && m.ranges[0] ? m.ranges[0][1] - m.ranges[0][0] : 0;
    api.postMessage({ type: 'open', file: m.file, line: line ?? m.line, column: sameLine ? m.column : 0, length });
  };

  /** Double-click in the preview: open the file the preview shows, which may lag behind the selection. */
  const openPreviewLine = (line: number) => {
    if (!preview) return;
    if (current && preview.file === current.file) openMatch(current, line);
    else api.postMessage({ type: 'open', file: preview.file, line, column: 0, length: 0 });
  };

  const openInFindWindow = () => {
    api.postMessage({ type: 'openInFindWindow', options, newTab: ui.openInNewTab });
  };

  const move = (delta: number) => {
    if (!results.length) return;
    setSelected((s) => Math.max(0, Math.min(results.length - 1, s + delta)));
  };

  const toggle = (key: 'caseSensitive' | 'wholeWord' | 'regex') => setOptions({ [key]: !options[key] });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      api.postMessage({ type: 'close' });
      return;
    }
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const k = e.key.toLowerCase();
      const map: Record<string, 'caseSensitive' | 'wholeWord' | 'regex'> = { c: 'caseSensitive', w: 'wholeWord', o: 'wholeWord', x: 'regex', r: 'regex' };
      if (map[k]) {
        e.preventDefault();
        toggle(map[k]);
        return;
      }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      openInFindWindow();
      return;
    }
    // Selects, buttons and other inputs (mask, checkboxes) keep their native keys.
    const target = e.target as HTMLElement | null;
    if (target && target !== inputRef.current && ['SELECT', 'BUTTON', 'INPUT', 'TEXTAREA'].includes(target.tagName)) return;
    const inTextarea = target?.tagName === 'TEXTAREA';
    if (e.key === 'ArrowDown' && !(inTextarea && e.altKey)) {
      e.preventDefault();
      move(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(-1);
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      move(PAGE);
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      move(-PAGE);
    } else if (e.key === 'Enter' && !e.shiftKey && !(inTextarea && ui.multilineInput)) {
      e.preventDefault();
      openMatch(current);
    }
  };

  const setScopeKind = (kind: ScopeKind) => {
    let scope: FindScope;
    switch (kind) {
      case 'project':
        scope = { kind };
        break;
      case 'module':
        scope = { kind, folder: folders[0]?.path ?? '' };
        break;
      case 'directory':
        scope = { kind, path: ui.directoryHistory[0] ?? folders[0]?.path ?? '', recursive: true };
        break;
      case 'scope':
        scope = { kind, which: 'openFiles' };
        break;
    }
    setOptions({ scope });
  };

  const setMaskEnabled = (enabled: boolean) => {
    setUi((u) => ({
      ...u,
      options: { ...u.options, mask: enabled ? maskText : null },
      maskHistory: enabled ? pushHistory(u.maskHistory, maskText) : u.maskHistory,
    }));
  };
  const changeMask = (text: string) => {
    setMaskText(text);
    setUi((u) => ({
      ...u,
      // Keep the mask enabled (and editable) while it is empty; only the checkbox sets null.
      options: { ...u.options, mask: text },
      maskHistory: text.trim() ? pushHistory(u.maskHistory, text) : u.maskHistory,
    }));
  };

  const setSplitRatio = (ratio: number) => setUi((u) => ({ ...u, splitRatio: clampSplitRatio(ratio) }));

  /** Drag the splitter between the results and the preview. */
  const startSplitDrag = (e: MouseEvent) => {
    if (e.button !== 0) return;
    // Keep focus (and the caret) in the search field, like IntelliJ.
    e.preventDefault();
    const body = bodyRef.current;
    if (!body) return;
    setDragging(true);
    const onMove = (ev: MouseEvent) => {
      // The button was released outside the webview, so no mouseup arrived.
      if (ev.buttons === 0) return onUp();
      const rect = body.getBoundingClientRect();
      if (rect.height > 0) setSplitRatio((ev.clientY - rect.top) / rect.height);
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const onSplitKeyDown = (e: KeyboardEvent) => {
    const next: Record<string, number> = {
      ArrowUp: ui.splitRatio - SPLIT_STEP,
      ArrowDown: ui.splitRatio + SPLIT_STEP,
      Home: MIN_SPLIT_RATIO,
      End: MAX_SPLIT_RATIO,
    };
    if (!(e.key in next)) return;
    // Don't let the dialog move the result selection.
    e.preventDefault();
    e.stopPropagation();
    setSplitRatio(next[e.key]);
  };

  const count = useMemo(() => countLabel(summary, options.query), [summary, options.query]);

  return (
    <div class="backdrop" onMouseDown={(e) => e.target === e.currentTarget && api.postMessage({ type: 'close' })}>
      <div class="dialog fif full" role="dialog" aria-label="Find in Files" onKeyDown={onKeyDown}>
        <header class="fif-header">
          <span class="title">Find in Files</span>
          <span class="muted count" data-testid="count">
            {count}
          </span>
          <span class="spacer" />
          <label class="mask-label">
            <input
              type="checkbox"
              checked={options.mask !== null}
              onChange={(e) => setMaskEnabled((e.target as HTMLInputElement).checked)}
              aria-label="File mask"
            />
            File mask:
          </label>
          <input
            class="combo-input mask-input"
            list="mask-history"
            value={maskText}
            disabled={options.mask === null}
            aria-label="File mask pattern"
            onChange={(e) => changeMask((e.target as HTMLInputElement).value)}
          />
          <datalist id="mask-history">
            {ui.maskHistory.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <button
            class="icon-button"
            title="Pin Window"
            aria-pressed={ui.pinned}
            onClick={() => setUi((u) => ({ ...u, pinned: !u.pinned }))}
          >
            <PinIcon />
          </button>
        </header>

        <div class={`search-field${summary.error ? ' has-error' : ''}`}>
          <span class="search-icon">
            <SearchIcon />
          </span>
          {ui.multilineInput ? (
            <textarea
              ref={inputRef}
              rows={3}
              value={options.query}
              aria-label="Search text"
              onInput={(e) => setOptions({ query: (e.target as HTMLTextAreaElement).value })}
            />
          ) : (
            <input
              ref={inputRef}
              type="text"
              value={options.query}
              aria-label="Search text"
              spellcheck={false}
              onInput={(e) => setOptions({ query: (e.target as HTMLInputElement).value })}
            />
          )}
          {options.query ? (
            <button class="icon-button" title="Clear" onClick={() => (setOptions({ query: '' }), focusInput())}>
              <CloseIcon />
            </button>
          ) : null}
          <button
            class="icon-button"
            title="New Line (multi-line search)"
            aria-pressed={ui.multilineInput}
            onClick={() => (setUi((u) => ({ ...u, multilineInput: !u.multilineInput })), setTimeout(() => focusInput(false), 0))}
          >
            <NewlineIcon />
          </button>
          <button class="icon-button text-toggle" title="Match Case (Alt+C)" aria-pressed={options.caseSensitive} onClick={() => toggle('caseSensitive')}>
            Cc
          </button>
          <button class="icon-button text-toggle" title="Words (Alt+W)" aria-pressed={options.wholeWord} onClick={() => toggle('wholeWord')}>
            W
          </button>
          <button class="icon-button text-toggle" title="Regex (Alt+X)" aria-pressed={options.regex} onClick={() => toggle('regex')}>
            .*
          </button>
        </div>
        {summary.error ? (
          <div class="error search-error" role="alert">
            {summary.error}
          </div>
        ) : null}

        <div class="scope-bar">
          {(
            [
              ['project', 'In Project'],
              ['module', 'Module'],
              ['directory', 'Directory'],
              ['scope', 'Scope'],
            ] as [ScopeKind, string][]
          ).map(([kind, label]) => (
            <button key={kind} class="scope-tab" aria-pressed={options.scope.kind === kind} onClick={() => setScopeKind(kind)}>
              {label}
            </button>
          ))}
          <div class="scope-detail">
            <ScopeDetail
              scope={options.scope}
              folders={folders}
              directoryHistory={ui.directoryHistory}
              onChange={(scope) => setOptions({ scope })}
              onPick={() => api.postMessage({ type: 'pickDirectory' })}
            />
          </div>
        </div>

        <div class="fif-body" ref={bodyRef}>
          <div class="list results" ref={listRef} role="listbox" aria-label="Results" style={{ flexBasis: `${ui.splitRatio * 100}%` }}>
            {results.map((m, i) => (
              <div
                key={`${m.file}:${m.line}:${i}`}
                class={i === selected ? 'row selected' : 'row'}
                role="option"
                aria-selected={i === selected}
                onMouseDown={(e) => (e.preventDefault(), setSelected(i))}
                onDblClick={() => openMatch(m)}
              >
                <Highlighted className="ellipsis line-text" text={m.text} ranges={m.ranges} />
                <span class="spacer" />
                <span class="muted location">
                  {m.fileName} {m.line}
                </span>
              </div>
            ))}
            {options.query && summary.done && !results.length && !summary.error ? <div class="empty">Nothing found</div> : null}
          </div>

          <div
            class={dragging ? 'splitter dragging' : 'splitter'}
            role="separator"
            tabIndex={0}
            aria-orientation="horizontal"
            aria-label="Resize preview"
            aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
            aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
            aria-valuenow={Math.round(ui.splitRatio * 100)}
            title="Drag to resize the preview (double-click to reset)"
            onMouseDown={startSplitDrag}
            onDblClick={() => setSplitRatio(DEFAULT_SPLIT_RATIO)}
            onKeyDown={onSplitKeyDown}
          />

          <Preview preview={current ? preview : null} onOpenLine={openPreviewLine} />
        </div>

        <footer class="fif-footer">
          <label>
            <input
              type="checkbox"
              checked={ui.openInNewTab}
              onChange={(e) => setUi((u) => ({ ...u, openInNewTab: (e.target as HTMLInputElement).checked }))}
            />
            Open results in new tab
          </label>
          <span class="spacer" />
          <span class="muted shortcut">Ctrl+Enter</span>
          <button class="secondary-button" onClick={openInFindWindow}>
            Open in Find Window
          </button>
        </footer>
      </div>
    </div>
  );
}

function scopeRecursive(scope: FindScope): boolean {
  return scope.kind === 'directory' ? scope.recursive : true;
}

interface ScopeDetailProps {
  scope: FindScope;
  folders: WorkspaceFolderView[];
  directoryHistory: string[];
  onChange(scope: FindScope): void;
  onPick(): void;
}

function ScopeDetail({ scope, folders, directoryHistory, onChange, onPick }: ScopeDetailProps) {
  switch (scope.kind) {
    case 'project':
      return null;
    case 'module':
      return (
        <label class="select-wrap">
          <select
            aria-label="Module"
            value={scope.folder}
            onChange={(e) => onChange({ kind: 'module', folder: (e.target as HTMLSelectElement).value })}
          >
            {folders.map((f) => (
              <option key={f.path} value={f.path}>
                {f.name}
              </option>
            ))}
          </select>
          <ChevronDown />
        </label>
      );
    case 'directory':
      return (
        <>
          <input
            class="combo-input directory-input"
            list="directory-history"
            aria-label="Directory"
            value={scope.path}
            onChange={(e) => onChange({ ...scope, path: (e.target as HTMLInputElement).value })}
          />
          <datalist id="directory-history">
            {directoryHistory.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
          <button class="icon-button" title="Browse…" onClick={onPick}>
            …
          </button>
          <button
            class="icon-button"
            title="Recursive"
            aria-pressed={scope.recursive}
            onClick={() => onChange({ ...scope, recursive: !scope.recursive })}
          >
            <RecursiveIcon />
          </button>
        </>
      );
    case 'scope':
      return (
        <label class="select-wrap">
          <select
            aria-label="Scope"
            value={scope.which}
            onChange={(e) => onChange({ kind: 'scope', which: (e.target as HTMLSelectElement).value as 'openFiles' | 'currentFile' })}
          >
            <option value="openFiles">Open Files</option>
            <option value="currentFile">Current File</option>
          </select>
          <ChevronDown />
        </label>
      );
  }
}
