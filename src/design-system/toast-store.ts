export type ToastTone = 'success' | 'info' | 'warning' | 'error';
export type ToastInput = {
  title: string;
  body?: string;
  tone?: ToastTone;
  /** Milliseconds before it closes by itself; errors stay until closed. */
  duration?: number;
};
export type ToastItem = Required<Omit<ToastInput, 'body'>> & { id: number; body: string | null };

/**
 * Short, non-blocking confirmations ("Saved", "OBS updated"). Toasts never carry the only
 * copy of important state: the page keeps its own status text for anything a user must act on.
 */
const limit = 3;
let items: readonly ToastItem[] = [];
let next = 1;
const listeners = new Set<() => void>();
function publish(value: readonly ToastItem[]) {
  items = value;
  for (const listener of listeners) listener();
}

export function showToast({ title, body, tone = 'success', duration }: ToastInput) {
  const id = next++;
  // The same message twice in a row replaces the first instead of stacking.
  const rest = items.filter((item) => !(item.title === title && item.body === (body ?? null)));
  publish(
    [
      ...rest,
      { id, title, body: body ?? null, tone, duration: duration ?? (tone === 'error' ? 0 : 5000) },
    ].slice(-limit),
  );
  return id;
}

export function dismissToast(id: number) {
  if (items.some((item) => item.id === id)) publish(items.filter((item) => item.id !== id));
}

/** Test helper: forget every toast. */
export function clearToasts() {
  publish([]);
}

export const subscribeToasts = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
export const toastSnapshot = () => items;
