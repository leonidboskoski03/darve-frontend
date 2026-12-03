import { SupportListLiveEventSchema } from '@/services/contracts/index';
import { createSseParser } from '@/services/realtime/index';

type ListPath =
  | '/api/support/tickets/events'
  | '/admin/v1/support/tickets/events'
  | '/admin/v1/support/queue/events';

export function subscribeSupportList({
  origin,
  path,
  authority,
  onRefresh,
  onIncoming,
  onDenied,
  fetcher = fetch,
}: {
  origin: string | undefined;
  path: ListPath;
  authority: AbortSignal;
  onRefresh: () => void;
  onIncoming: () => void;
  onDenied: (status: number) => void;
  fetcher?: typeof fetch;
}) {
  const lifetime = new AbortController();
  const signal = AbortSignal.any([authority, lifetime.signal]);
  let retryMs = 1000,
    failures = 0;
  async function run() {
    if (!origin) return;
    while (!signal.aborted && failures < 5) {
      const request = new AbortController();
      let watchdog: ReturnType<typeof setTimeout> | undefined;
      const touch = () => {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => request.abort(), 45_000);
      };
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
      let invalid = false;
      const cancel = () => {
        void reader?.cancel().catch(() => {});
      };
      signal.addEventListener('abort', cancel, { once: true });
      request.signal.addEventListener('abort', cancel, { once: true });
      try {
        touch();
        const response = await fetcher(origin + path, {
          credentials: 'include',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          headers: { Accept: 'text/event-stream' },
          signal: AbortSignal.any([signal, request.signal]),
        });
        if (signal.aborted) return;
        if ([401, 403, 404].includes(response.status)) {
          onDenied(response.status);
          return;
        }
        if (response.status === 429 || response.status === 503) {
          const after = Number(response.headers.get('Retry-After'));
          if (Number.isSafeInteger(after) && after > 0) retryMs = Math.min(30_000, after * 1000);
          throw new Error('Support list temporarily unavailable');
        }
        if (
          !response.ok ||
          response.redirected ||
          !response.body ||
          !response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')
        )
          return;
        let seen = false;
        const parser = createSseParser(
          (frame) => {
            if (signal.aborted) return;
            invalid = true;
            const data: unknown = JSON.parse(frame.data);
            const event = SupportListLiveEventSchema.parse({
              event: frame.event,
              data,
            });
            if (
              frame.id ||
              (!seen && event.event !== 'resync_required') ||
              (seen && event.event === 'resync_required')
            )
              throw new Error('Invalid support list event');
            invalid = false;
            seen = true;
            failures = 0;
            touch();
            if (event.event === 'heartbeat') return;
            if (event.event === 'changed' && event.data.incoming) onIncoming();
            onRefresh();
          },
          (milliseconds) => {
            retryMs = Math.min(30_000, Math.max(500, milliseconds));
          },
          1024,
        );
        reader = response.body.getReader();
        while (!signal.aborted) {
          const part = await reader.read();
          if (part.done) {
            parser.end();
            break;
          }
          parser.push(part.value);
        }
      } catch {
        if (invalid || signal.aborted) return;
      } finally {
        clearTimeout(watchdog);
        signal.removeEventListener('abort', cancel);
        request.signal.removeEventListener('abort', cancel);
        request.abort();
        await reader?.cancel().catch(() => {});
      }
      if (signal.aborted || ++failures >= 5) return;
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', done);
          resolve();
        };
        const timer = setTimeout(done, retryMs * Math.min(8, 2 ** (failures - 1)));
        signal.addEventListener('abort', done, { once: true });
        if (signal.aborted) done();
      });
    }
  }
  void run();
  return () => lifetime.abort();
}
