import { useEffect, useState } from 'react';

// Each mounted account gets a finite schedule. Successful canonical reads alone
// determine synchronization; a receipt never changes the displayed balance.
export function useAccountSync(pending: boolean, refresh: () => Promise<unknown>) {
  const [exhausted, setExhausted] = useState(false);
  useEffect(() => {
    if (!pending) return;
    let cancelled = false;
    const started = Date.now();
    const delays = [1000, 3000, 10000, 20000, 30000];
    let timer: ReturnType<typeof setTimeout>;
    const next = (index: number) => {
      if (cancelled) return;
      if (index === delays.length) {
        setExhausted(true);
        return;
      }
      timer = setTimeout(
        () => {
          void refresh().finally(() => next(index + 1));
        },
        Math.max(0, started + delays[index]! - Date.now()),
      );
    };
    next(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [pending, refresh]);
  return exhausted;
}
