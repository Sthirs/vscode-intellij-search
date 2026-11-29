/** Message protocol between the extension host and the two webviews. Pure types only. */

export type Range = [start: number, end: number];

// ───────────────────────────── Find in Files ─────────────────────────────

export type FindScope =
  | { kind: 'project' }
  | { kind: 'module'; folder: string }
  | { kind: 'directory'; path: string; recursive: boolean }
  | { kind: 'scope'; which: 'openFiles' | 'currentFile' };

export interface FindOptions {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  /** `null` when the "File mask" checkbox is unchecked. */
  mask: string | null;
  scope: FindScope;
}

export interface FindUiState {
  options: FindOptions;
  maskHistory: string[];
  directoryHistory: string[];
  multilineInput: boolean;
  openInNewTab: boolean;
  pinned: boolean;
}

export interface TextMatchView {
  /** Absolute file path. */
  file: string;
  fileName: string;
  /** Path relative to its workspace folder, `/` separated. */
  relPath: string;
  /** 1-based. */
  line: number;
  /** 0-based UTF-16 column of the first match in the original line. */
  column: number;
  /** Display text (trimmed / clipped). */
  text: string;
  /** Match ranges inside `text`. */
  ranges: Range[];
  /** Match ranges inside the original (unclipped) line, for the preview. */
  lineRanges: Range[];
}

export interface Token {
  /** text */
  t: string;
  /** css color */
  c?: string;
  /** font style bit flags: 1 italic, 2 bold, 4 underline */
  s?: number;
}

export interface PreviewPayload {
  requestId: number;
  file: string;
  fileName: string;
  dir: string;
  /** 1-based number of the first line in `lines`. */
  startLine: number;
  lines: Token[][];
  focusLine: number;
  focusRanges: Range[];
  background?: string;
  foreground?: string;
}

export interface WorkspaceFolderView {
  name: string;
  path: string;
}

export type FindToHost =
  | { type: 'ready' }
  | { type: 'search'; requestId: number; options: FindOptions }
  | { type: 'preview'; requestId: number; file: string; line: number; ranges: Range[]; column: number }
  | { type: 'open'; file: string; line: number; column: number; length: number }
  | { type: 'openInFindWindow'; options: FindOptions; newTab: boolean }
  | { type: 'pickDirectory' }
  | { type: 'state'; state: FindUiState }
  | { type: 'close' }
  | { type: 'focusLost' }
  | { type: 'focusRegained' };

export type FindToWebview =
  | { type: 'init'; state: FindUiState; folders: WorkspaceFolderView[]; initialQuery?: string }
  | {
      type: 'results';
      requestId: number;
      matches: TextMatchView[];
      /** true for the first batch of a request (replace instead of append). */
      reset: boolean;
      done: boolean;
      matchCount: number;
      fileCount: number;
      limitHit: boolean;
      error?: string;
    }
  | ({ type: 'preview' } & PreviewPayload)
  | { type: 'directoryPicked'; path: string }
  | { type: 'reopen'; initialQuery?: string };

// ─────────────────────────── Search Everywhere ───────────────────────────

export type IconView =
  | { kind: 'svg'; src: string }
  | { kind: 'font'; char: string; fontFamily: string; color?: string; size?: string }
  | { kind: 'codicon'; name: 'file' | 'folder' | 'root-folder' };

export interface FontFaceView {
  family: string;
  src: string;
  format?: string;
  weight?: string;
  style?: string;
}

export interface SearchItemView {
  id: string;
  name: string;
  /** Directory shown next to the name (relative, or absolute for root folders). */
  dir: string;
  absPath: string;
  isFolder: boolean;
  folderName: string;
  nameRanges: Range[];
  dirRanges: Range[];
  icon: IconView;
}

/** A popup size set by the user, in CSS pixels. */
export interface PopupSize {
  width: number;
  height: number;
}

export interface SearchEverywhereState {
  query: string;
  everywhere: boolean;
  pinned: boolean;
  /** `null` = default size (full width). */
  size: PopupSize | null;
}

export type SeToHost =
  | { type: 'ready' }
  | { type: 'search'; requestId: number; query: string; everywhere: boolean }
  | { type: 'open'; id: string; isFolder: boolean; split: boolean; query: string }
  | { type: 'state'; state: SearchEverywhereState }
  | { type: 'close' }
  | { type: 'focusLost' }
  | { type: 'focusRegained' };

export type SeToWebview =
  | { type: 'init'; state: SearchEverywhereState; fonts: FontFaceView[] }
  | { type: 'results'; requestId: number; items: SearchItemView[]; indexing: boolean }
  | { type: 'reopen' };
