import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  ids,
  staffSession,
  ticket,
  queue,
  message,
  envelope,
  errorBody,
  recoveryFixture,
} from '../../src/services/staff-support/fixture.test-helper';
const contextId = '52345678-1234-4234-8234-123456789012';
const api = 'http://127.0.0.1:3320',
  fixture = (thread = false) =>
    'http://127.0.0.1:4175/tests/fixtures/staff-work.html' +
    (thread ? '?ticketId=' + ids.ticket : '');
const cors = {
  'access-control-allow-origin': 'http://127.0.0.1:4175',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'Content-Type,X-Staff-CSRF,Idempotency-Key',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    headers: cors,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });
async function scenario(
  page: Page,
  {
    owner = false,
    ownerCoins = false,
    lost = false,
    lostStatus = false,
    denied = false,
    listGate = undefined as Promise<void> | undefined,
  } = {},
) {
  const messages: ReturnType<typeof message>[] = [
    { ...message(), author: 'streamer', body: 'Synthetic creator question' },
  ];
  const notes: ReturnType<typeof message>[] = [{ ...message(), body: 'Synthetic private note' }];
  const state = {
    current: ticket(),
    extra: [] as ReturnType<typeof ticket>[],
    available: false,
    availabilityRevision: 0,
    messages,
    notes,
    readMarks: [] as Record<string, unknown>[],
    writes: [] as { path: string; key: string | undefined; body: Record<string, unknown> }[],
    reads: [] as string[],
    receipts: new Map<string, unknown>(),
    lost: false,
    denied,
  };
  await page.route(api + '/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (req.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (url.pathname === '/admin/v1/session') {
      const session = staffSession(owner);
      if (ownerCoins) session.permissions.push('coins.read');
      await json(route, envelope(session));
      return;
    }
    if (url.pathname.endsWith('/auth/email-code')) {
      await json(route, envelope({ state: 'none_pending' }));
      return;
    }
    if (state.denied && url.pathname.startsWith('/admin/v1/support/tickets/')) {
      await json(route, errorBody('NOT_FOUND'), 404);
      return;
    }
    if (req.method() === 'GET') {
      state.reads.push(url.pathname + url.search);
      if (
        url.pathname === '/admin/v1/support/tickets/events' ||
        url.pathname === '/admin/v1/support/queue/events'
      ) {
        await listGate;
        await route.fulfill({
          headers: cors,
          contentType: 'text/event-stream',
          body:
            'retry: 30000\n\nevent: resync_required\ndata: {}\n\n' +
            (listGate ? 'event: changed\ndata: {"incoming":true}\n\n' : ''),
        });
        return;
      }
      if (url.pathname.endsWith('/events')) {
        await route.fulfill({
          headers: cors,
          contentType: 'text/event-stream',
          body:
            'retry: 30000\n\nevent: resync_required\ndata: ' +
            JSON.stringify({
              ticketId: ids.ticket,
              revision: state.current.staffRevision,
              readSequence: state.current.readSequence,
              unread: state.current.unread,
              noteReadSequence: state.current.noteReadSequence,
              noteUnread: state.current.noteUnread,
            }) +
            '\n\n',
        });
        return;
      }
      if (url.pathname.endsWith('/availability'))
        await json(
          route,
          envelope({ available: state.available, revision: state.availabilityRevision }),
        );
      else if (url.pathname.endsWith('/queue'))
        await json(route, envelope({ items: [queue()], nextCursor: null }));
      else if (url.pathname.endsWith('/tickets'))
        await json(route, envelope({ items: [...state.extra, state.current], nextCursor: null }));
      else if (url.pathname.includes('/recovery/'))
        // A linked challenge also loads its recovery view (extend/continue) for the owner.
        await json(
          route,
          envelope({
            ...recoveryFixture(),
            ticketRevision: state.current.staffRevision,
            contextRevision: state.current.contextRevision,
            authorityRevision: state.current.authorityRevision,
          }),
        );
      else if (url.pathname.endsWith('/context-options'))
        await json(
          route,
          envelope({
            items: [
              {
                kind: 'challenge',
                id: contextId,
                label: 'Creator challenge',
                occurredAt: new Date().toISOString(),
              },
            ],
            nextOffset: null,
          }),
        );
      else if (url.pathname.endsWith('/messages') || url.pathname.endsWith('/notes'))
        await json(
          route,
          envelope({
            items: url.pathname.endsWith('/notes') ? state.notes : state.messages,
            nextCursor: null,
          }),
        );
      else await json(route, envelope(state.current));
      return;
    }
    const body: unknown = req.postDataJSON();
    if (typeof body !== 'object' || !body) throw Error('Invalid synthetic body');
    const input = body as Record<string, unknown>,
      key = req.headers()['idempotency-key'];
    if (url.pathname.endsWith('/read')) state.readMarks.push(input);
    else state.writes.push({ path: url.pathname, key, body: input });
    if (key && state.receipts.has(key)) {
      await json(route, envelope(state.receipts.get(key)));
      return;
    }
    let result: unknown = { ticketId: ids.ticket };
    if (url.pathname.endsWith('/availability')) {
      state.available = Boolean(input.available);
      state.availabilityRevision++;
      result = { available: state.available, revision: state.availabilityRevision };
    } else if (url.pathname.endsWith('/claims')) {
      state.current.assigneeId = ids.agent;
      state.current.authorityRevision++;
    } else if (url.pathname.endsWith('/messages') || url.pathname.endsWith('/notes')) {
      const notes = url.pathname.endsWith('/notes'),
        collection = notes ? state.notes : state.messages;
      const added = { ...message(collection.length + 1), body: String(input.body) };
      collection.push(added);
      state.current.staffRevision++;
      if (!notes) state.current.revision++;
      result = {
        ticketId: ids.ticket,
        messageId: added.id,
        confirmation: {
          sequence: added.sequence,
          createdAt: added.createdAt,
          revision: state.current.staffRevision,
        },
      };
    } else if (url.pathname.endsWith('/read')) {
      if (input.notes) {
        state.current.noteReadSequence = Number(input.sequence);
        state.current.noteUnread = 0;
      } else {
        state.current.readSequence = Number(input.sequence);
        state.current.unread = 0;
      }
      result = { ticketId: ids.ticket, sequence: Number(input.sequence) };
    } else if (url.pathname.endsWith('/context-links')) {
      state.current.contexts.push(input.context as (typeof state.current.contexts)[number]);
      state.current.contextRevision++;
      state.current.revision++;
      state.current.staffRevision++;
    } else if (url.pathname.endsWith('/status')) {
      state.current.status = input.status as ReturnType<typeof ticket>['status'];
      state.current.revision++;
      state.current.staffRevision++;
    } else if (url.pathname.endsWith('/reassignments')) {
      state.current.assigneeId = String(input.assigneeId);
      state.current.assigneeRole = 'SUPPORT';
      state.current.authorityRevision++;
      state.current.staffRevision++;
    }
    if (key) state.receipts.set(key, result);
    if (
      ((lost && url.pathname.endsWith('/messages')) ||
        (lostStatus && url.pathname.endsWith('/status'))) &&
      !state.lost
    ) {
      state.lost = true;
      await route.abort();
      return;
    }
    await json(route, envelope(result));
  });
  return state;
}
async function open(page: Page) {
  await page.goto(fixture(true));
  await expect(page.getByText('Synthetic creator question', { exact: true })).toBeVisible();
}
test('sign-in never opts into availability and an unavailable Support cannot preload the queue', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture());
  await expect(page.getByText('Not available for new tickets', { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Unread' })).toBeVisible();
  await expect(page.getByText(/Ticket #12345678/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mute support sounds' })).toBeVisible();
  expect(state.writes).toHaveLength(0);
  await page.getByRole('button', { name: 'Unassigned queue', exact: true }).click();
  await expect(
    page.getByText('The unassigned queue is visible when you’re available to take new tickets.', {
      exact: true,
    }),
  ).toBeVisible();
  expect(state.reads.some((path) => path.includes('/queue'))).toBe(false);
  await page.getByRole('button', { name: 'Become available', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Claim ticket', exact: true })).toBeVisible();
  expect(state.writes[0]?.body).toEqual({ available: true, expectedRevision: 0 });
});
test('availability opt-in and reviewed queue claim use current revisions without private preloading', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture());
  await page.getByRole('button', { name: 'Become available for tickets', exact: true }).click();
  await expect(page.getByText('Available for new tickets', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Unassigned queue', exact: true }).click();
  await page.getByRole('button', { name: 'Edit claim reason', exact: true }).click();
  expect(
    state.reads.some(
      (path) =>
        path.startsWith('/admin/v1/support/tickets/') &&
        path !== '/admin/v1/support/tickets/events',
    ),
  ).toBe(false);
  await page
    .getByLabel('Claim reason (optional)', { exact: true })
    .fill('Reviewed queue assignment');
  await page.getByRole('button', { name: 'Confirm ticket claim', exact: true }).click();
  await expect(page.getByText('Synthetic creator question', { exact: true })).toBeVisible();
  expect(state.writes[1]?.body).toEqual({
    reason: 'Reviewed queue assignment',
    expectedAuthorityRevision: 5,
  });
});
test('keeps conversation and internal note text, writes and read marks separate', async ({
  page,
}) => {
  const state = await scenario(page);
  await open(page);
  await expect(page.locator('.staff-work-messages').getByText('Ada Creator')).toBeVisible();
  await expect(page.getByText('Ticket #12345678', { exact: true })).toBeVisible();
  await expect(page.getByText('Synthetic private note', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /Internal notes \(/ }).click();
  await expect(page.getByText('Synthetic private note', { exact: true })).toBeVisible();
  await expect(page.getByText('Synthetic creator question', { exact: true })).toHaveCount(0);
  await page.getByText('Synthetic private note', { exact: true }).scrollIntoViewIfNeeded();
  await expect
    .poll(() => state.readMarks.find((mark) => mark.notes))
    .toEqual({ sequence: 1, notes: true });
  await expect(page.getByRole('button', { name: 'Internal notes (0 unread)' })).toBeVisible();
  const messages = page.locator('.staff-work-messages');
  await messages.evaluate((element) => element.setAttribute('data-persisted', 'yes'));
  await page.getByLabel('Internal note (required)', { exact: true }).fill('Another internal note');
  await page.getByRole('button', { name: 'Save internal note', exact: true }).click();
  await expect(
    page.locator('.staff-work-messages').getByText('Another internal note', { exact: true }),
  ).toBeVisible();
  await expect(messages).toHaveAttribute('data-persisted', 'yes');
  await expect(messages.locator('.staff-work-message-own').last()).toContainText(
    'Another internal note',
  );
  expect(state.writes[0]?.path.endsWith('/notes')).toBe(true);
  expect(state.writes[0]?.body).toEqual({
    body: 'Another internal note',
    expectedAuthorityRevision: 5,
  });
});
test('does not repeat a lost reply and explicitly retries the exact held staff request', async ({
  page,
}) => {
  const state = await scenario(page, { lost: true });
  await open(page);
  await page
    .getByLabel('Creator reply (required)', { exact: true })
    .fill('One synthetic public reply');
  await page.getByRole('button', { name: 'Send creator reply', exact: true }).click();
  await expect(page.getByText(/The result is unconfirmed/)).toBeVisible();
  expect(state.writes).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry same staff request', exact: true }).click();
  await expect(
    page.locator('.staff-work-messages').getByText('One synthetic public reply', { exact: true }),
  ).toBeVisible();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0]).toEqual(state.writes[1]);
  expect(state.messages).toHaveLength(2);
});

test('adds an authorized creator resource from the owner ticket picker', async ({ page }) => {
  const state = await scenario(page, { owner: true });
  await open(page);
  await page.getByRole('button', { name: 'Add related context' }).click();
  await page.getByRole('combobox', { name: 'Resource', exact: true }).selectOption(contextId);
  await page
    .getByLabel('Reason for linking (required)', { exact: true })
    .fill('Relevant to the ticket');
  await page.getByRole('button', { name: 'Link context', exact: true }).click();
  // The linked item is listed by its kind, with its own remove action.
  await expect(page.getByRole('button', { name: 'Remove Challenge', exact: true })).toBeVisible();
  expect(state.writes[0]?.body).toEqual({
    context: { kind: 'challenge', id: contextId },
    expectedContextRevision: 0,
    operation: 'add',
    reason: 'Relevant to the ticket',
  });
});
test('requires reviewed status change and preserves its uncertain request across refresh', async ({
  page,
}) => {
  const state = await scenario(page, { lostStatus: true });
  await open(page);
  await page.getByLabel('New ticket status', { exact: true }).selectOption('resolved');
  await page.getByLabel('Status reason (required)', { exact: true }).fill('Issue answered');
  await expect(
    page.getByRole('button', { name: 'Confirm status change', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('checkbox', {
      name: 'I reviewed this status change and any creator-visible reply.',
      exact: true,
    })
    .check();
  await page.getByRole('button', { name: 'Confirm status change', exact: true }).click();
  await expect(page.getByText(/The result is unconfirmed/)).toBeVisible();
  await page.getByRole('button', { name: 'Refresh ticket', exact: true }).click();
  await expect(
    page.getByText('This ticket is resolved. A creator reply can reopen it.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Retry same staff request', exact: true }).click();
  await expect(page.getByText(/The server recorded this request/)).toBeVisible();
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0]).toEqual(state.writes[1]);
  expect(state.writes[0]?.body).toMatchObject({
    status: 'resolved',
    expectedRevision: 2,
    expectedAuthorityRevision: 5,
    reason: 'Issue answered',
  });
});
test('Support cannot see reassignment while owner administrator confirms the exact target', async ({
  page,
}) => {
  const state = await scenario(page, { owner: true });
  await open(page);
  await page.getByLabel('Target staff ID (required)', { exact: true }).fill(ids.other);
  await page
    .getByLabel('Reassignment reason (required)', { exact: true })
    .fill('Reviewed available target');
  await expect(
    page.getByRole('button', { name: 'Confirm reassignment', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('checkbox', {
      name: 'I reviewed the exact target staff ID and reassignment reason.',
      exact: true,
    })
    .check();
  await page.getByRole('button', { name: 'Confirm reassignment', exact: true }).click();
  await expect(page.getByText('Assignment: Support', { exact: true })).toBeVisible();
  expect(state.writes[0]?.body).toMatchObject({
    assigneeId: ids.other,
    expectedAuthorityRevision: 5,
  });
});
test('clears private notes and drafts when ticket access is lost', async ({ page }) => {
  const state = await scenario(page);
  await open(page);
  await expect(page.getByRole('heading', { name: 'Reassign ticket', exact: true })).toHaveCount(0);
  await page
    .getByLabel('Creator reply (required)', { exact: true })
    .fill('Private discarded draft');
  await page.getByText('Synthetic creator question', { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Creator conversation (0 unread)' })).toBeVisible();
  state.denied = true;
  await page.getByRole('button', { name: 'Refresh ticket', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Support desk', exact: true })).toBeVisible();
  await expect(page.locator('textarea')).toHaveCount(0);
  await expect(page.getByText('Synthetic creator question', { exact: true })).toHaveCount(0);
  expect(state.writes).toHaveLength(0);
});
test('retains authoritative redaction and clears mounted drafts on refresh', async ({ page }) => {
  const state = await scenario(page);
  await open(page);
  await page.getByLabel('Creator reply (required)', { exact: true }).fill('Old private draft');
  state.messages = state.messages.map((item) => ({
    ...item,
    body: null,
    redacted: true,
  }));
  state.current.staffRevision++;
  await page.getByRole('button', { name: 'Refresh ticket', exact: true }).click();
  await expect(
    page.getByText('This message is no longer available.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Creator reply (required)', { exact: true })).toHaveValue('');
});
test('supports keyboard submission, reduced motion, axe and 320px reflow', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await scenario(page);
  await open(page);
  await page.getByLabel('Creator reply (required)', { exact: true }).focus();
  await page.keyboard.type('Keyboard public response');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Send creator reply', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.locator('.staff-work-messages').getByText('Keyboard public response', { exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 320, height: 780 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('opens the ticket creator’s coin account without reloading the staff portal', async ({
  page,
}) => {
  const state = await scenario(page, { owner: true, ownerCoins: true });
  await open(page);
  await page
    .locator('html')
    .evaluate((element) => element.setAttribute('data-same-document', 'yes'));
  await page.getByRole('link', { name: 'Open coin account', exact: true }).click();
  await expect(page).toHaveURL(
    'http://127.0.0.1:4175/coins?view=account&owner=' + state.current.ownerId,
  );
  await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
});

test('updates the live conversation list in place and plays the incoming sound', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      override createOscillator() {
        document.documentElement.dataset.supportSound = 'played';
        return super.createOscillator();
      }
    };
  });
  let release!: () => void;
  const listGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const state = await scenario(page, { listGate });
  await page.goto(fixture());
  const list = page.locator('.staff-work-tickets');
  await expect(list).toBeVisible();
  await list.evaluate((element) => element.setAttribute('data-mounted-list', 'yes'));
  await page.getByRole('button', { name: 'Mute support sounds' }).click();
  await page.getByRole('button', { name: 'Unmute support sounds' }).click();
  await expect(page.locator('html')).not.toHaveAttribute('data-support-sound', 'played');
  state.extra.push({ ...ticket(), id: ids.other, subject: 'New incoming conversation', unread: 1 });
  release();
  await expect(list.locator('li').first()).toContainText('New incoming conversation');
  await expect(list.locator('li').first().getByRole('img', { name: 'Unread' })).toBeVisible();
  await expect(list).toHaveAttribute('data-mounted-list', 'yes');
  await expect(page.locator('html')).toHaveAttribute('data-support-sound', 'played');
});

test('shows the assignee role without exposing another staff member’s ID', async ({ page }) => {
  const state = await scenario(page, { owner: true });
  state.current.assigneeRole = 'SUPPORT';
  state.current.assigneeName = 'Support Operator';
  await open(page);
  await expect(
    page.getByText('Assignment: Support Operator (Support)', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('.staff-work-ticket-meta')).not.toContainText(ids.agent);
});
