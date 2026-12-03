import { expect, it, vi } from 'vitest';
import { subscribeSupportList } from './index';

function connect() {
  const authority = new AbortController();
  const onRefresh = vi.fn(),
    onIncoming = vi.fn(),
    onDenied = vi.fn();
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const cancel = vi.fn();
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      new ReadableStream<Uint8Array>({
        start: (out) => {
          stream = out;
        },
        cancel,
      }),
      { headers: { 'Content-Type': 'text/event-stream' } },
    ),
  );
  subscribeSupportList({
    origin: 'https://example.test',
    path: '/api/support/tickets/events',
    authority: authority.signal,
    onRefresh,
    onIncoming,
    onDenied,
    fetcher,
  });
  return {
    authority,
    onRefresh,
    onIncoming,
    onDenied,
    fetcher,
    cancel,
    push: (event: string, data: unknown, prefix = '') =>
      stream.enqueue(
        new TextEncoder().encode(
          prefix + 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n',
        ),
      ),
  };
}

it('resyncs and refreshes quietly, and notifies only for an incoming change', async () => {
  const watch = connect();
  try {
    watch.push('resync_required', {});
    watch.push('heartbeat', {});
    watch.push('changed', { incoming: false });
    watch.push('changed', { incoming: true });
    await vi.waitFor(() => expect(watch.onRefresh).toHaveBeenCalledTimes(3));
    expect(watch.onIncoming).toHaveBeenCalledOnce();
    expect(watch.fetcher).toHaveBeenCalledWith(
      'https://example.test/api/support/tickets/events',
      expect.objectContaining({
        credentials: 'include',
        cache: 'no-store',
      }),
    );
  } finally {
    watch.authority.abort();
    await vi.waitFor(() => expect(watch.cancel).toHaveBeenCalledOnce());
  }
});

it.each([
  ['changed', { incoming: true }, ''],
  ['resync_required', { ticketId: 'private' }, ''],
  ['resync_required', {}, 'id: replay\n'],
])('closes invalid list hints without acting on them', async (name, data, prefix) => {
  const watch = connect();
  try {
    watch.push(name, data, prefix);
    await vi.waitFor(() => expect(watch.cancel).toHaveBeenCalledOnce());
    expect(watch.onRefresh).not.toHaveBeenCalled();
    expect(watch.onIncoming).not.toHaveBeenCalled();
  } finally {
    watch.authority.abort();
  }
});
