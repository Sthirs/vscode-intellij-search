import { useLayoutEffect, useRef } from 'preact/hooks';
import type { PreviewPayload } from '../../src/shared/protocol';
import { overlayRanges } from '../shared/tokens';

export interface PreviewProps {
  preview: PreviewPayload | null;
  onOpenLine(line: number): void;
}

function styleFor(c?: string, s?: number): string | undefined {
  let css = c ? `color:${c};` : '';
  if (s) {
    if (s & 1) css += 'font-style:italic;';
    if (s & 2) css += 'font-weight:bold;';
    if (s & 4) css += 'text-decoration:underline;';
  }
  return css || undefined;
}

export function Preview({ preview, onOpenLine }: PreviewProps) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const container = ref.current;
    const focus = container?.querySelector('.focus-line') as HTMLElement | null;
    if (container && focus) container.scrollTop = Math.max(0, focus.offsetTop - container.clientHeight / 2);
  }, [preview]);

  if (!preview) return <div class="preview empty-preview" />;
  return (
    <div class="preview">
      <div class="preview-header">
        <span class="preview-file">{preview.fileName}</span>
        <span class="muted ellipsis">{preview.dir}</span>
      </div>
      <div
        class="preview-code"
        ref={ref}
        style={{ background: preview.background, color: preview.foreground }}
      >
        {preview.lines.map((tokens, i) => {
          const lineNo = preview.startLine + i;
          const isFocus = lineNo === preview.focusLine;
          const parts = isFocus ? overlayRanges(tokens, preview.focusRanges) : tokens;
          return (
            <div
              key={lineNo}
              class={isFocus ? 'code-line focus-line' : 'code-line'}
              data-line={lineNo}
              onDblClick={() => onOpenLine(lineNo)}
            >
              <span class="gutter">{lineNo}</span>
              <span class="code">
                {parts.map((p, j) => (
                  <span key={j} class={'hl' in p && p.hl ? 'preview-match' : undefined} style={styleFor(p.c, p.s)}>
                    {p.t}
                  </span>
                ))}
                {parts.length === 0 ? ' ' : null}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
