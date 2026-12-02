import { useEffect, useEffectEvent, useRef, useState } from 'react';

export function useVisibleMessageRead({
  channel,
  sequences,
  readThrough,
  hasUnread,
  onRead,
}: {
  channel: string;
  sequences: readonly { sequence: number }[] | undefined;
  readThrough: number;
  hasUnread: boolean;
  onRead: (sequence: number) => Promise<void>;
}) {
  const [list, setList] = useState<HTMLOListElement | null>(null);
  const watermarks = useRef(
    new Map<string, { confirmed: number; pending: boolean; flush?: (() => void) | undefined }>(),
  );
  const read = useEffectEvent(onRead);

  useEffect(() => {
    if (!list || !sequences?.length || !hasUnread || typeof IntersectionObserver === 'undefined')
      return;

    const progress = watermarks.current.get(channel) ?? {
      confirmed: 0,
      pending: false,
      flush: undefined,
    };
    watermarks.current.set(channel, progress);
    const visible = new Set<number>();
    let active = true;
    const flush = () => {
      if (!active || progress.pending || document.visibilityState !== 'visible') return;
      const start = Math.max(readThrough, progress.confirmed);
      let last = start;
      for (const { sequence } of sequences) {
        if (sequence <= last) continue;
        if (sequence !== last + 1 || !visible.has(sequence)) break;
        last = sequence;
      }
      if (last === start) return;
      progress.pending = true;
      void read(last).then(
        () => {
          progress.confirmed = last;
          progress.pending = false;
          progress.flush?.();
        },
        () => {
          progress.pending = false;
        },
      );
    };

    progress.flush = flush;
    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState !== 'visible') return;
        for (const entry of entries) {
          const sequence = Number(entry.target.getAttribute('data-message-sequence'));
          if (
            entry.isIntersecting &&
            entry.intersectionRect.height > 0 &&
            entry.intersectionRect.width > 0
          )
            visible.add(sequence);
          else visible.delete(sequence);
        }
        flush();
      },
      { threshold: [0, 0.001] },
    );
    const observe = () => {
      observer.disconnect();
      observer.takeRecords();
      visible.clear();
      if (document.visibilityState === 'visible')
        list.querySelectorAll('[data-message-sequence]').forEach((item) => observer.observe(item));
    };
    document.addEventListener('visibilitychange', observe);
    observe();
    return () => {
      active = false;
      if (progress.flush === flush) progress.flush = undefined;
      observer.disconnect();
      document.removeEventListener('visibilitychange', observe);
    };
  }, [channel, hasUnread, list, readThrough, sequences]);
  return setList;
}
