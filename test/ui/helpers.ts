import { act } from '@testing-library/preact';
import { vi } from 'vitest';

export function mockApi<T>() {
  const posted: T[] = [];
  const of = <K extends string>(type: K) =>
    posted.filter((m) => (m as { type: string }).type === type) as Extract<T, { type: K }>[];
  const last = <K extends string>(type: K) => {
    const all = of(type);
    return all[all.length - 1];
  };
  return { posted, api: { postMessage: vi.fn((m: T) => void posted.push(m)) }, of, last };
}

/** Simulate a message from the extension host. */
export async function hostSend(data: unknown): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin }));
  });
}

export async function flush(ms = 0): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** Result rows of the popup list (not <option>s of selects). */
export const rows = () => Array.from(document.querySelectorAll('.list .row')) as HTMLElement[];
