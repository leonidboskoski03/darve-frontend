import { act, cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createStaffAccess } from '@/services/staff-access/index';
import { StaffWorkspace } from './workspace';

const ids = {
  ticket: '12345678-1234-4234-8234-123456789012',
  agent: '22345678-1234-4234-8234-123456789012',
};
const envelope = (data: unknown) => ({
  schemaVersion: 1,
  serverTime: new Date().toISOString(),
  data,
});
const errorBody = () => ({
  schemaVersion: 1,
  serverTime: new Date().toISOString(),
  error: {
    code: 'UNAUTHENTICATED',
    message: 'Synthetic unavailable',
    requestId: 'synthetic',
    retryable: false,
    retryAfterSeconds: null,
    issues: [],
    refetch: null,
  },
});
const staffSession = () => ({
  state: 'authenticated',
  staff: { id: ids.agent, role: 'SUPPORT', revision: 1 },
  permissions: [
    'tickets.assigned.read',
    'tickets.reply',
    'tickets.note',
    'tickets.availability.write',
  ],
  expiresAt: new Date(Date.now() + 600000).toISOString(),
  authenticatedAt: new Date().toISOString(),
  csrfToken: 's'.repeat(43),
});
const ticket = () => ({
  id: ids.ticket,
  category: 'account',
  status: 'open',
  revision: 2,
  contextRevision: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  contexts: [],
  unread: 1,
  readSequence: 0,
  ownerId: ids.agent,
  assigneeId: ids.agent,
  authorityRevision: 5,
  staffRevision: 9,
  noteUnread: 1,
  noteReadSequence: 0,
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
const flush = async () => {
  for (let n = 0; n < 80; n++) await Promise.resolve();
};
it.each([false, true])('counts page load/reload and an idle minute (ticket=%s)', async (open) => {
  vi.useFakeTimers();
  const paths: string[] = [];
  let push!: ReadableStreamDefaultController<Uint8Array>;
  const hint = (event: string) =>
    new TextEncoder().encode(
      `event: ${event}\ndata: ${JSON.stringify({ ticketId: ids.ticket, revision: 9, readSequence: 0, unread: 1, noteUnread: 1, noteReadSequence: 0 })}\n\n`,
    );
  const send = vi
    .fn<(input: RequestInfo | URL) => Promise<Response>>()
    .mockImplementation(async (input) => {
      await Promise.resolve();
      const path = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      ).pathname;
      paths.push(path);
      if (path.endsWith('/events'))
        return new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              push = c;
              c.enqueue(hint('resync_required'));
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      let data: unknown;
      let status = 200;
      if (path.endsWith('/session')) data = staffSession();
      else if (path.endsWith('/email-code')) {
        data = errorBody();
        status = 401;
      } else if (path.endsWith('/availability')) data = { available: false, revision: 1 };
      else if (path.endsWith('/tickets')) data = { items: [], nextCursor: null };
      else if (path.endsWith('/messages')) data = { items: [], nextCursor: null };
      else if (path.endsWith('/coins')) {
        data = errorBody();
        status = 503;
      } else data = ticket();
      return new Response(JSON.stringify(status === 200 ? envelope(data) : data), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    });
  vi.stubGlobal('fetch', send);
  const access = createStaffAccess({
    origin: 'https://staff.example.test',
    frontendOrigin: 'https://staff.example.test',
    authorizationEndpoint: 'https://identity.example.test/authorize',
    fetcher: send,
  });
  try {
    access.start();
    await access.inspect();
    render(
      <StaffWorkspace
        access={access}
        id={open ? ids.ticket : undefined}
        onOpen={() => {}}
        onList={() => {}}
      />,
    );
    await act(flush);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
      await flush();
    });
    const load = paths.length;
    expect(load).toBe(open ? 8 : 4);
    for (let n = 0; n < 6; n++)
      await act(async () => {
        if (open) push.enqueue(hint('heartbeat'));
        await vi.advanceTimersByTimeAsync(10000);
        await flush();
      });
    console.info(
      JSON.stringify({
        view: open ? 'ticket' : 'desk',
        load,
        idleMinute: paths.length - load,
        paths,
      }),
    );
    expect(paths.length - load).toBe(0);
    expect(paths.filter((p) => p.endsWith('/session'))).toHaveLength(1);
  } finally {
    cleanup();
    access.stop();
  }
});
