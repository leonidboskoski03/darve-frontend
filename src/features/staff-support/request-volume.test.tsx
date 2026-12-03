import { useSyncExternalStore } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
  creatorDisplayName: 'Ada Creator',
  subject: 'Login trouble',
  lastActivityAt: new Date().toISOString(),
  lastMessageSide: 'creator' as const,
  messageCount: 2,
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
              c.enqueue(
                open
                  ? hint('resync_required')
                  : new TextEncoder().encode('event: resync_required\ndata: {}\n\n'),
              );
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      let data: unknown;
      let status = 200;
      if (path.endsWith('/session')) data = staffSession();
      else if (path.endsWith('/email-code')) data = { state: 'none_pending' };
      else if (path.endsWith('/availability')) data = { available: false, revision: 1 };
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
    expect(load).toBe(open ? 8 : 5);
    for (let n = 0; n < 6; n++)
      await act(async () => {
        push.enqueue(
          open ? hint('heartbeat') : new TextEncoder().encode('event: heartbeat\ndata: {}\n\n'),
        );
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

it('shows useful rows and claims in one click with an audited default reason', async () => {
  const session = staffSession();
  session.permissions.push('tickets.queue.read');
  const send = vi
    .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
    .mockImplementation(async (input, init) => {
      await Promise.resolve();
      const path = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      ).pathname;
      if (path.endsWith('/email-code'))
        return new Response(JSON.stringify(envelope({ state: 'none_pending' })), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      let data: unknown = path.endsWith('/session')
        ? session
        : path.endsWith('/availability')
          ? { available: true, revision: 1 }
          : init?.method === 'POST'
            ? { ticketId: ids.ticket }
            : { items: [ticket()], nextCursor: null };
      if (path.endsWith('/queue')) {
        const t = ticket();
        data = {
          items: [
            {
              id: t.id,
              category: t.category,
              status: t.status,
              createdAt: t.createdAt,
              authorityRevision: t.authorityRevision,
              creatorDisplayName: t.creatorDisplayName,
              subject: t.subject,
              lastActivityAt: t.lastActivityAt,
              lastMessageSide: t.lastMessageSide,
              messageCount: t.messageCount,
              unread: t.unread,
            },
          ],
          nextCursor: null,
        };
      }
      return new Response(JSON.stringify(envelope(data)), {
        headers: { 'content-type': 'application/json' },
      });
    });
  const access = createStaffAccess({
    origin: 'https://staff.example.test',
    frontendOrigin: 'https://staff.example.test',
    authorizationEndpoint: 'https://identity.example.test/authorize',
    fetcher: send,
  });
  access.start();
  await access.inspect();
  const onOpen = vi.fn();
  try {
    render(<StaffWorkspace access={access} onOpen={onOpen} onList={() => undefined} />);
    expect(await screen.findByText('Login trouble')).toBeInTheDocument();
    expect(screen.getByText(/Ada Creator.*Just now.*Creator wrote last/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Unread' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unassigned queue' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Claim ticket' }));
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledWith(ids.ticket));
    const claim = send.mock.calls.find(([input]) =>
      (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url).endsWith(
        '/claims',
      ),
    );
    expect(JSON.parse(typeof claim?.[1]?.body === 'string' ? claim[1].body : '{}')).toEqual({
      expectedAuthorityRevision: 5,
      reason: 'Taking this ticket',
    });
  } finally {
    cleanup();
    access.stop();
  }
});

it('keeps a reply draft across hide/show but clears it when the session is revoked', async () => {
  function GuardedWorkspace({ access }: { access: ReturnType<typeof createStaffAccess> }) {
    const state = useSyncExternalStore(access.subscribe, access.getSnapshot);
    return state.phase === 'authenticated' ? (
      <StaffWorkspace
        key={state.scope.id}
        access={access}
        id={ids.ticket}
        onOpen={() => undefined}
        onList={() => undefined}
      />
    ) : (
      <p>Session closed</p>
    );
  }
  const session = staffSession();
  let revoked = false;
  const send = vi
    .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
    .mockImplementation(async (input) => {
      await Promise.resolve();
      const path = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      ).pathname;
      if (path.endsWith('/email-code'))
        return new Response(JSON.stringify(envelope({ state: 'none_pending' })), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      if (path.endsWith('/events'))
        return new Response(new ReadableStream({ start() {} }), {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      const data = path.endsWith('/session')
        ? revoked
          ? { state: 'signed_out' }
          : session
        : path.endsWith('/' + ids.ticket)
          ? ticket()
          : { items: [], nextCursor: null };
      return new Response(JSON.stringify(envelope(data)), {
        headers: { 'content-type': 'application/json' },
      });
    });
  const access = createStaffAccess({
    origin: 'https://staff.example.test',
    frontendOrigin: 'https://staff.example.test',
    authorizationEndpoint: 'https://identity.example.test/authorize',
    fetcher: send,
  });
  access.start();
  await access.inspect();
  try {
    render(<GuardedWorkspace access={access} />);
    const reply = await screen.findByLabelText('Creator reply (required)');
    fireEvent.change(reply, { target: { value: 'Draft to keep' } });
    const scope = access.getSnapshot().scope;
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    expect(reply).toHaveValue('Draft to keep');
    visibility.mockReturnValue('visible');
    await act(async () => {
      fireEvent(document, new Event('visibilitychange'));
      await access.inspect();
    });
    expect(access.getSnapshot().scope).toBe(scope);
    expect(reply).toHaveValue('Draft to keep');
    revoked = true;
    await act(async () => {
      await access.inspect();
      await flush();
    });
    expect(scope.signal.aborted).toBe(true);
    expect(screen.queryByDisplayValue('Draft to keep')).not.toBeInTheDocument();
    visibility.mockRestore();
  } finally {
    cleanup();
    access.stop();
  }
});
