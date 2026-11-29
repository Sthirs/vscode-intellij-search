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

/** Post `focusLost` when the webview loses focus. */
export function useFocusLoss(onLost: () => void): void {
  const ref = useRef(onLost);
  ref.current = onLost;
  useEffect(() => {
    const listener = () => ref.current();
    window.addEventListener('blur', listener);
    return () => window.removeEventListener('blur', listener);
  }, []);
}

/** Keep the selected row visible. */
export function scrollIntoViewIfNeeded(container: HTMLElement | null, selector: string): void {
  const el = container?.querySelector(selector) as HTMLElement | null;
  if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest' });
}
