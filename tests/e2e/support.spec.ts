import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  ids,
  ticket,
  message,
  envelope,
  errorBody,
} from '../../src/services/support/fixture.test-helper';
import { syntheticReportingSession } from '../../src/services/reporting/fixture.test-helper';
const fixture = (id = '') =>
  'http://127.0.0.1:4175/tests/fixtures/creator.html?view=support' + (id ? '&ticketId=' + id : '');
const cors = {
  'access-control-allow-origin': 'http://127.0.0.1:4175',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'X-CSRF-Token,Content-Type,Idempotency-Key',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};
const json = (route: Route, data: unknown, status = 200) =>
  route.fulfill({
    status,
    headers: cors,
    contentType: 'application/json',
    body: JSON.stringify(data),
  });
async function scenario(
  page: Page,
  options: {
    noTerms?: boolean;
    empty?: boolean;
    messages?: number;
    lostReply?: boolean;
    denied?: boolean;
    stalePage?: boolean;
    listGate?: Promise<void>;
  } = {},
) {
  const state = {
    current: ticket(),
    extra: [] as ReturnType<typeof ticket>[],
    messages: Array.from({ length: options.messages ?? 2 }, (_, n) => message(n + 1)),
    created: !options.empty,
    readMarks: [] as Record<string, unknown>[],
    posts: [] as { path: string; key: string | undefined; body: Record<string, unknown> }[],
    events: 0,
    reads: [] as string[],
    receipts: new Map<string, unknown>(),
    lost: false,
    expired: false,
    denied: Boolean(options.denied),
    privateNote: 'PRIVATE-NOTE-MUST-STAY-HIDDEN',
  };
  await page.route('http://127.0.0.1:3310/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (url.pathname === '/api/session') {
      await json(
        route,
        options.noTerms
          ? {
              ...syntheticReportingSession,
              user: {
                ...syntheticReportingSession.user,
                termsStatus: {
                  status: 'unconfigured',
                  requiredVersion: null,
                  acceptedVersion: null,
                  acceptedAt: null,
                },
              },
            }
          : syntheticReportingSession,
      );
      return;
    }
    if (state.expired) {
      await json(route, errorBody('SESSION_REQUIRED'), 401);
      return;
    }
    if (url.pathname === '/api/session/logout') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (state.denied && url.pathname.startsWith('/api/support/tickets/')) {
      await json(route, errorBody('RESOURCE_NOT_FOUND'), 404);
      return;
    }
    if (request.method() === 'GET') {
      state.reads.push(url.pathname + url.search);
      if (url.pathname === '/api/support/tickets/events') {
        await options.listGate;
        await route.fulfill({
          headers: cors,
          contentType: 'text/event-stream',
          body:
            'retry: 30000\n\nevent: resync_required\ndata: {}\n\n' +
            (options.listGate ? 'event: changed\ndata: {"incoming":true}\n\n' : ''),
        });
        return;
      }
      if (url.pathname.endsWith('/events')) {
        state.events++;
        await route.fulfill({
          headers: cors,
          contentType: 'text/event-stream',
          body:
            'retry: 30000\n\nevent: resync_required\ndata: ' +
            JSON.stringify({
              ticketId: ids.ticket,
              revision: state.current.revision,
              readSequence: state.current.readSequence,
              unread: state.current.unread,
            }) +
            '\n\n',
        });
        return;
      }
      if (url.pathname.endsWith('/context-options')) {
        await json(
          route,
          envelope({
            items: [
              {
                kind: 'challenge',
                id: ids.context,
                label: 'Synthetic challenge',
                occurredAt: new Date().toISOString(),
              },
            ],
            nextOffset: null,
          }),
        );
        return;
      }
      if (url.pathname.endsWith('/messages')) {
        if (url.searchParams.get('cursor') && options.stalePage) {
          await json(route, errorBody('CONFLICT'), 409);
          return;
        }
        const offset = url.searchParams.get('cursor') ? 20 : 0;
        await json(
          route,
          envelope({
            items: state.messages.slice(offset, offset + 20),
            nextCursor: state.messages.length > offset + 20 ? 'opaque-messages-page-two' : null,
          }),
        );
        return;
      }
      if (url.pathname === '/api/support/summary') {
        await json(
          route,
          envelope({ needsReply: 0, active: state.created ? 1 : 0, resolved: 0, unreadTickets: 0 }),
        );
        return;
      }
      if (url.pathname === '/api/support/tickets') {
        await json(
          route,
          envelope({
            items: state.created ? [...state.extra, state.current] : [],
            nextCursor: url.searchParams.has('cursor')
              ? null
              : state.created
                ? 'opaque-tickets-page-two'
                : null,
          }),
        );
        return;
      }
      await json(route, envelope(state.current));
      return;
    }
    const body: unknown = request.postDataJSON();
    if (typeof body !== 'object' || body === null) throw new Error('Invalid synthetic command');
    const input = body as Record<string, unknown>;
    const key = request.headers()['idempotency-key'];
    if (url.pathname.endsWith('/read')) state.readMarks.push(input);
    else state.posts.push({ path: url.pathname, key, body: input });
    if (key && state.receipts.has(key)) {
      await json(route, envelope(state.receipts.get(key)));
      return;
    }
    let result: unknown = { ticketId: ids.ticket };
    if (url.pathname === '/api/support/tickets' || url.pathname.endsWith('/messages')) {
      if (url.pathname === '/api/support/tickets') {
        state.current.subject = typeof input.subject === 'string' ? input.subject : null;
        if (Array.isArray(input.contexts))
          state.current.contexts = input.contexts as typeof state.current.contexts;
      }
      state.created = true;
      const next = message(state.messages.length + 1);
      next.author = 'streamer';
      next.body = String(input.body);
      state.messages.push(next);
      state.current.revision++;
      if (state.current.status === 'resolved') state.current.status = 'open';
      result = {
        ticketId: ids.ticket,
        messageId: next.id,
        confirmation: {
          sequence: next.sequence,
          createdAt: next.createdAt,
          revision: state.current.revision,
        },
      };
    } else if (url.pathname.endsWith('/read')) {
      state.current.readSequence = Number(input.sequence);
      state.current.unread = state.messages.filter(
        (item) => item.author === 'staff' && item.sequence > state.current.readSequence,
      ).length;
      result = { ticketId: ids.ticket, sequence: Number(input.sequence) };
    } else if (url.pathname.endsWith('/context-links')) {
      if (input.operation === 'add')
        state.current.contexts = [
          { kind: 'challenge', id: ids.context, label: 'Synthetic challenge' },
        ];
      else state.current.contexts = [];
      state.current.contextRevision++;
      state.current.revision++;
    }
    if (key) state.receipts.set(key, result);
    if (options.lostReply && url.pathname.endsWith('/messages') && !state.lost) {
      state.lost = true;
      await route.abort();
      return;
    }
    await json(route, envelope(result));
  });
  return state;
}
async function openThread(page: Page) {
  await page.goto(fixture(ids.ticket));
  await expect(page.getByText('Synthetic support reply 2', { exact: true })).toBeVisible();
}
test('support remains available before terms acceptance and uses creator navigation', async ({
  page,
}) => {
  const state = await scenario(page, { noTerms: true });
  await page.goto(fixture());
  await expect(
    page.getByRole('heading', { name: 'Your conversations', exact: true }),
  ).toBeVisible();
  const more = page.getByRole('button', { name: 'More', exact: true });
  if (await more.isVisible()) await more.click();
  await expect(
    page
      .getByRole('navigation', { name: /^(Workspace|More pages)$/ })
      .getByRole('link', { name: 'Support', exact: true })
      .filter({ visible: true }),
  ).toHaveAttribute('aria-current', 'page');
  expect(state.posts).toHaveLength(0);
});
test('creates a durable ticket only after an explicit plain-text form submit', async ({ page }) => {
  const state = await scenario(page, { empty: true });
  await page.goto(fixture());
  await expect(page.getByRole('heading', { name: 'No conversations yet' })).toBeVisible();
  await page.getByRole('button', { name: 'New ticket', exact: true }).click();
  await page.getByLabel('Subject (optional)', { exact: true }).fill('Login trouble');
  await page
    .getByLabel('Message', { exact: true })
    .fill('Synthetic question <img src=x onerror=alert(1)>');
  await page.getByRole('button', { name: 'Link an item (optional)' }).click();
  await page.getByRole('option', { name: 'Challenge', exact: true }).click();
  await page.getByRole('combobox', { name: 'Challenge', exact: true }).selectOption(ids.context);
  expect(state.posts).toHaveLength(0);
  await page.getByRole('button', { name: 'Send to support', exact: true }).click();
  await expect(page).toHaveURL('http://127.0.0.1:4175/support/' + ids.ticket);
  await expect(page.getByRole('heading', { name: 'Login trouble', exact: true })).toBeVisible();
  await expect(
    page.getByText('Synthetic question <img src=x onerror=alert(1)>', { exact: true }),
  ).toBeVisible();
  expect(state.posts).toHaveLength(1);
  expect(state.posts[0]?.body).toMatchObject({
    subject: 'Login trouble',
    contexts: [{ kind: 'challenge', id: ids.context }],
  });
  expect(state.posts[0]?.key).toMatch(/^[a-f0-9-]{36}$/);
  await expect(page.locator('.support-messages img')).toHaveCount(0);
});
test('reads only the displayed watermark and reopens a resolved ticket on explicit reply', async ({
  page,
}) => {
  const state = await scenario(page);
  state.current.status = 'resolved';
  await page.addInitScript(() => {
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', { get: () => visibility });
    window.addEventListener('test-show-support-tab', () => {
      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
    });
  });
  await openThread(page);
  await expect(page.getByText(/Ticket #12345678/)).toBeVisible();
  expect(state.readMarks).toHaveLength(0);
  const second = page.getByText('Synthetic support reply 2', { exact: true });
  await second.evaluate((element) => {
    element.closest('li')?.style.setProperty('margin-top', '200vh');
  });
  await page.locator('.support-messages li').first().scrollIntoViewIfNeeded();
  await page.evaluate(() => window.dispatchEvent(new Event('test-show-support-tab')));
  await expect.poll(() => state.readMarks.at(-1)).toEqual({ sequence: 1, notes: false });
  await second.scrollIntoViewIfNeeded();
  await expect.poll(() => state.readMarks.at(-1)).toEqual({ sequence: 2, notes: false });
  const messages = page.locator('.support-messages');
  await messages.evaluate((element) => element.setAttribute('data-persisted', 'yes'));
  await page.getByLabel('Your reply', { exact: true }).fill('Synthetic follow-up');
  await page.getByRole('button', { name: 'Send and reopen', exact: true }).click();
  await expect(page.getByText('Synthetic follow-up', { exact: true })).toBeVisible();
  await expect(page.locator('.support-status')).toHaveText('Waiting for Darve');
  await expect(messages).toHaveAttribute('data-persisted', 'yes');
  await expect(messages.locator('.support-message--streamer').last()).toContainText(
    'Synthetic follow-up',
  );
  expect(state.posts).toHaveLength(1);
});
test('keeps the same key and exact body after an unknown reply without automatic writes', async ({
  page,
}) => {
  const state = await scenario(page, { lostReply: true });
  await openThread(page);
  await page.getByLabel('Your reply', { exact: true }).fill('One held reply');
  await page.getByRole('button', { name: 'Send reply', exact: true }).click();
  await expect(page.getByText(/The result is unconfirmed/)).toBeVisible();
  expect(state.posts).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry same support request', exact: true }).click();
  await expect(page.getByText('One held reply', { exact: true })).toBeVisible();
  expect(state.posts).toHaveLength(2);
  expect(state.posts[0]).toEqual(state.posts[1]);
  expect(state.messages.filter((item) => item.body === 'One held reply')).toHaveLength(1);
});
test('adds and explicitly confirms removal of owned context with a reason/revision', async ({
  page,
}) => {
  const state = await scenario(page);
  await openThread(page);
  await page.getByRole('button', { name: 'Link an item', exact: true }).click();
  await page.getByRole('combobox', { name: 'Challenge', exact: true }).selectOption(ids.context);
  await page
    .getByLabel('Why is it related? (required)', { exact: true })
    .fill('Synthetic related challenge');
  await page.getByRole('button', { name: 'Link item', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Synthetic challenge', exact: true }),
  ).toBeVisible();
  expect(state.posts[0]?.body.expectedContextRevision).toBe(0);
  await page.getByRole('button', { name: 'Remove Synthetic challenge', exact: true }).click();
  expect(state.posts).toHaveLength(1);
  await page
    .getByLabel('Reason for removal (required)', { exact: true })
    .fill('No longer relevant');
  await page.getByRole('button', { name: 'Confirm removal', exact: true }).click();
  await expect(page.getByText('Nothing linked yet.', { exact: true })).toBeVisible();
  expect(state.posts[1]?.body).toMatchObject({
    operation: 'revoke',
    expectedContextRevision: 1,
    reason: 'No longer relevant',
  });
});
test('loads every opaque message page into one conversation and clears a draft when redacted history is refreshed', async ({
  page,
}) => {
  const state = await scenario(page, { messages: 25 });
  await openThread(page);
  await expect(page.getByText('Synthetic support reply 25', { exact: true })).toBeVisible();
  expect(state.reads.some((path) => path.includes('cursor=opaque-messages-page-two'))).toBe(true);
  await page.getByLabel('Your reply', { exact: true }).fill('Private draft to discard');
  state.messages = state.messages.map((item) => ({ ...item, body: null, redacted: true }));
  state.current.revision++;
  await page.getByRole('button', { name: 'Refresh conversation', exact: true }).click();
  await expect(page.getByText('This message is no longer available.')).toHaveCount(25);
  await expect(page.getByLabel('Your reply', { exact: true })).toHaveValue('');
  await expect(page.getByText('Synthetic support reply 25', { exact: true })).toHaveCount(0);
});
test('discards an expired cursor and refetches the current first page', async ({ page }) => {
  const state = await scenario(page, { messages: 25, stalePage: true });
  await openThread(page);
  await expect(page.getByText('Synthetic support reply 2', { exact: true })).toBeVisible();
  await expect(page.getByText('Some newer messages couldn’t be loaded.')).toBeVisible();
  expect(state.posts).toHaveLength(0);
});
test('clears inaccessible conversation content and drafts without staff data or automatic commands', async ({
  page,
}) => {
  const state = await scenario(page);
  await openThread(page);
  await page.getByLabel('Your reply', { exact: true }).fill('Clear this private draft');
  state.denied = true;
  await page.getByRole('button', { name: 'Refresh conversation', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Conversation unavailable', exact: true }),
  ).toBeVisible();
  await expect(page.locator('textarea')).toHaveCount(0);
  await expect(page.getByText('Synthetic support reply 2', { exact: true })).toHaveCount(0);
  await expect(page.getByText(state.privateNote)).toHaveCount(0);
  expect(state.posts).toHaveLength(0);
});
test('supports keyboard, reduced motion, accessible labels and narrow-screen reflow', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await scenario(page);
  await openThread(page);
  await page.getByLabel('Your reply', { exact: true }).focus();
  await page.keyboard.type('Keyboard-only reply');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Send reply', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByText('Keyboard-only reply', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 780 });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('prelinks context when opening a ticket from a resource', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(fixture() + '&context=challenge&resource=' + ids.context);
  await expect(page.getByText('This challenge will be linked.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: /^Challenge/ })).toBeChecked();
  await page.getByLabel('Message', { exact: true }).fill('Help with this challenge');
  await page.getByRole('button', { name: 'Send to support', exact: true }).click();
  await expect
    .poll(() => state.posts[0]?.body.contexts)
    .toEqual([{ kind: 'challenge', id: ids.context }]);
});

test('shows an unread dot and keeps the sound mute preference after reloading the list', async ({
  page,
}) => {
  await scenario(page);
  await page.goto(fixture());
  await expect(page.getByRole('img', { name: 'Unread' })).toBeVisible();
  await expect(page.getByText(/Ticket #12345678/)).toBeVisible();
  const mute = page.getByRole('button', { name: 'Mute support sounds' });
  await expect(mute).toBeVisible();
  await mute.click();
  const unmute = page.getByRole('button', { name: 'Unmute support sounds' });
  await expect(unmute).toBeVisible();
  await page.goto(fixture());
  await expect(unmute).toBeVisible();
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
  const list = page.locator('.support-ticket-list');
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

test('lists five conversations per page and keeps the page in the URL', async ({ page }) => {
  await scenario(page);
  const first = page.waitForRequest((request) => request.url().includes('/api/support/tickets?'));
  await page.goto(fixture());
  expect(new URL((await first).url()).searchParams.get('limit')).toBe('5');
  const pager = page.getByRole('navigation', { name: 'Conversation pages' });
  await expect(pager.getByRole('button', { name: 'Page 1' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const second = page.waitForRequest((request) =>
    request.url().includes('cursor=opaque-tickets-page-two'),
  );
  await pager.getByRole('button', { name: 'Next', exact: true }).click();
  await second;
  await expect(page).toHaveURL(/[?&]page=2/);
  await expect(pager.getByRole('button', { name: 'Page 2' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await pager.getByRole('button', { name: 'Prev', exact: true }).click();
  await expect(page).not.toHaveURL(/page=/);
});
