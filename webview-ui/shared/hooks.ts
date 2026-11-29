import { useEffect, useRef } from 'preact/hooks';

/** Subscribe to messages from the extension host. */
export function useHostMessages<T>(handler: (msg: T) => void): void {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = (e: MessageEvent) => {
      // The extension host posts from the webview's own origin; ignore anything else.
      if (e.origin !== window.location.origin) return;
      ref.current(e.data as T);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, []);
}

/** Report when the webview loses focus and when focus returns to it. */
export function useFocusLoss(onLost: () => void, onRegained: () => void): void {
  const lost = useRef(onLost);
  const regained = useRef(onRegained);
  lost.current = onLost;
  regained.current = onRegained;
  useEffect(() => {
    const onBlur = () => lost.current();
    const onFocus = () => regained.current();
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
    };
  }, []);
}

/** Keep the selected row visible. */
export function scrollIntoViewIfNeeded(container: HTMLElement | null, selector: string): void {
  const el = container?.querySelector(selector) as HTMLElement | null;
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
}
