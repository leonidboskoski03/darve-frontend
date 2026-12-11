import { test, expect, type Page, type Route } from '@playwright/test';
import { muteWorkspaceAlerts } from './workspace-session';
import AxeBuilder from '@axe-core/playwright';
import {
  dashboardFixture,
  reportingChallenge,
  analyticsFixture,
  declarationFixture,
  syntheticReportingSession,
  reportingIds as ids,
  stamp,
} from '../../src/services/reporting/fixture.test-helper';
import {
  connectionFixture,
  discoveryFixture,
  roundFixture,
} from '../../src/services/collection/fixture.test-helper';
const base = 'http://127.0.0.1:4175/tests/fixtures/creator.html';
const fixture = (view: string, extra = '') =>
  `${base}?view=${view}&timeZone=UTC&challengeId=${ids.challenge}&roundId=${ids.round}${extra}`;
const cors = {
  'access-control-allow-origin': 'http://127.0.0.1:4175',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'X-CSRF-Token,Content-Type,Idempotency-Key',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};
const envelope = (data: unknown) => ({ schemaVersion: 1, serverTime: stamp, data });
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: cors,
    body: JSON.stringify(body),
  });
const failure = (code: string) => ({
  schemaVersion: 1,
  serverTime: stamp,
  error: {
    code,
    message: 'private fixture message',
    requestId: 'synthetic-reporting',
    retryable: false,
    retryAfterSeconds: null,
    issues: [],
    refetch: null,
  },
});
async function scenario(
  page: Page,
  options: { partial?: boolean; declare?: (route: Route) => Promise<void> } = {},
) {
  const second = reportingChallenge();
  second.id = ids.other;
  second.funding.state = 'pending';
  second.performance.state = 'awaiting_funding';
  const state = {
    summary: dashboardFixture(),
    challenge: reportingChallenge(),
    analytics: analyticsFixture(),
    second,
    summaryQueries: [] as string[],
    declarations: [] as { key: string | undefined; body: unknown }[],
    reads: [] as string[],
    expired: false,
    readFailure: false,
    activeRound: false,
    overlappingWindows: false,
    windowsClosed: false,
    displayUnavailable: false,
    writes: [] as string[],
  };
  await page.route('http://127.0.0.1:3310/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (request.method() !== 'GET') state.writes.push(url.pathname);
    if (url.pathname === '/api/session') {
      await json(
        route,
        state.expired
          ? { authenticated: false, csrfToken: null, user: null, expiresAt: null }
          : syntheticReportingSession,
      );
      return;
    }
    if (state.expired) {
      await json(route, failure('SESSION_REQUIRED'), 401);
      return;
    }
    if (url.pathname === '/api/connections') {
      await json(route, envelope({ items: [connectionFixture()], nextCursor: null }));
      return;
    }
    if (url.pathname.endsWith('/broadcasts')) {
      await json(route, discoveryFixture());
      return;
    }
    if (url.pathname === '/api/dashboard/summary') {
      state.summaryQueries.push(url.search);
      const data = structuredClone(state.summary);
      data.period.timeZone = url.searchParams.get('timeZone')!;
      if (url.searchParams.has('fromDate')) {
        data.period.fromDate = url.searchParams.get('fromDate')!;
        data.period.throughDate = url.searchParams.get('throughDate')!;
        data.period.startInclusive = '2026-03-28T23:00:00.000Z';
        data.period.endExclusive = '2026-03-29T22:00:00.000Z';
      }
      if (url.searchParams.has('broadcastId'))
        data.currentStream = {
          selection: 'selected',
          broadcastId: url.searchParams.get('broadcastId'),
          provider: 'TWITCH',
          state: 'unavailable',
          reason: 'observation_stale',
          observedAt: null,
          freshUntil: null,
          liveViewers: null,
          totals: null,
        };
      await json(route, envelope(data));
      return;
    }
    if (url.pathname.endsWith('/completion-declarations')) {
      state.declarations.push({
        key: request.headers()['idempotency-key'],
        body: request.postDataJSON(),
      });
      if (options.declare) {
        await options.declare(route);
        return;
      }
      state.challenge.performance = {
        ...state.challenge.performance,
        revision: 2,
        state: 'declared_complete',
        declarationId: ids.other,
        declaredAt: stamp,
        streamContextStatus: 'confirmed_original_broadcast',
      };
      const ack = declarationFixture();
      ack.data.provider = state.challenge.stream.provider;
      if (state.challenge.performanceAuthority?.revision) {
        ack.schemaVersion = 2;
        ack.data = {
          ...ack.data,
          broadcastId: state.challenge.performanceAuthority.broadcastId,
          performanceAuthorityRevision: state.challenge.performanceAuthority.revision,
          continuationId: state.challenge.performanceAuthority.authorizationId!,
        };
        state.challenge.performance.streamContextStatus = 'confirmed_authorized_broadcast';
      }
      await json(route, ack, 201);
      return;
    }
    state.reads.push(url.pathname);
    if (state.readFailure) {
      await route.abort('failed');
      return;
    }
    if (url.pathname === '/api/rounds/current') {
      await json(route, envelope(state.activeRound ? { roundId: ids.round } : null));
      return;
    }
    if (url.pathname === '/api/rounds/' + ids.round) {
      const round = roundFixture();
      round.data.id = ids.round;
      round.data.ownerId = syntheticReportingSession.user.id;
      await json(route, round);
      return;
    }
    if (url.pathname === '/api/overlay-displays/current') {
      if (state.displayUnavailable) await json(route, failure('RESOURCE_NOT_FOUND'), 404);
      else
        await json(
          route,
          envelope({
            displayId: ids.other,
            version: 1,
            roundId: ids.round,
            challengeId: ids.other,
          }),
        );
      return;
    }
    if (
      url.pathname === '/api/payment-accounts/stripe' ||
      url.pathname === '/api/payment-accounts/paypal'
    ) {
      const stripe = url.pathname.endsWith('/stripe');
      await json(
        route,
        envelope({
          environment: 'test',
          state: stripe ? 'unconfigured' : 'pending',
          version: stripe ? null : 1,
          country: stripe ? null : 'US',
          currencies: [],
          observedAt: null,
          validUntil: null,
          ...(stripe ? {} : { walletActive: false, cardsActive: false }),
        }),
      );
      return;
    }
    if (url.pathname === '/api/challenges' || url.pathname === '/api/challenges/current') {
      const current = url.pathname.endsWith('/current');
      const all = current
        ? state.windowsClosed
          ? []
          : state.overlappingWindows
            ? [state.challenge, state.second]
            : [state.challenge]
        : [state.challenge, state.second];
      const items =
        options.partial && !current
          ? all.slice(
              url.searchParams.has('cursor') ? 1 : 0,
              url.searchParams.has('cursor') ? 2 : 1,
            )
          : all;
      await json(
        route,
        envelope({
          items,
          nextCursor:
            options.partial && !current && !url.searchParams.has('cursor')
              ? stamp + '|' + ids.challenge
              : null,
        }),
      );
      return;
    }
    if (url.pathname === '/api/challenges/' + ids.challenge) {
      await json(route, envelope(state.challenge));
      return;
    }
    if (url.pathname.endsWith('/analytics')) {
      await json(route, envelope(state.analytics));
      return;
    }
    await route.fulfill({ status: 404, headers: cors });
  });
  await muteWorkspaceAlerts(page);
  return state;
}
async function capture(page: Page, name: string) {
  if (!process.env.F05_CAPTURE_DIR) return;
  await page.locator('main').focus();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${process.env.F05_CAPTURE_DIR}/${name}-${test.info().project.name}.png`,
    fullPage: true,
  });
}
async function openDeclaration(page: Page) {
  await page.getByRole('button', { name: 'Declare completion', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Mark as completed?', exact: true }),
  ).toBeVisible();
}
const consent = 'I did this challenge live, on the stream it was picked on.';
test('creator challenge updates to Goal reached and labels the amount held', async ({ page }) => {
  const state = await scenario(page);
  const funded = structuredClone(state.challenge.funding);
  state.challenge.funding.state = 'pending';
  state.challenge.funding.goalReachedAt = null;
  state.challenge.funding.eligibleGross = '500';
  state.challenge.funding.unclassifiedGross = '500';
  state.challenge.terms.fundingClosesAt = new Date(Date.parse(stamp) + 60_000).toISOString();
  await page.goto(fixture('challenge'));
  await expect(page.getByRole('heading', { name: 'Funding', exact: true })).toBeVisible();
  await expect(page.getByText(/Contributions are paused while Darve verifies/)).toBeVisible();
  await expect(page.getByText('Goal reached', { exact: true })).toHaveCount(0);
  state.challenge.funding = funded;
  await expect(page.getByText('Goal reached', { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Held for this challenge', { exact: true })).toBeVisible();
});
test.describe('creator’s local clock and sharing', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('challenge details share the exact public address and render local deadlines', async ({
    page,
    context,
  }) => {
    const state = await scenario(page);
    const challenge = state.challenge;
    challenge.allowedActions = ['view_public'];
    const shareUrl = 'https://public.example/contribute/' + challenge.publicId;
    challenge.contributionUrl = shareUrl;
    challenge.funding.state = 'pending';
    challenge.funding.goalReachedAt = null;
    challenge.terms.fundingClosesAt = new Date(Date.parse(stamp) + 18 * 60_000).toISOString();
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
      origin: new URL(base).origin,
    });
    await page.goto(fixture('challenge'));
    const card = page.getByRole('article');
    await expect(card.getByRole('link', { name: 'Open public page' })).toHaveAttribute(
      'href',
      '/contribute/' + challenge.publicId,
    );
    await expect(card.locator('time')).toContainText(/\d{1,2}:\d{2}\s[AP]M/);
    await expect(card.getByText('· Closes in 18 min')).toBeVisible();
    await card.getByRole('button', { name: 'Copy payment link' }).click();
    await expect(page.getByText('Payment link copied', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shareUrl);
    await card.getByRole('button', { name: 'Copy chat message with link' }).click();
    await expect(page.getByText('Chat message copied', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      'Support the challenge: ' + shareUrl,
    );
  });
});
test('synthetic owner public handoff stays on the product route and is withdrawn when source content is restricted', async ({
  page,
}) => {
  const state = await scenario(page);
  state.challenge.allowedActions = ['view_public'];
  state.challenge.contributionUrl =
    'https://untrusted.example/contribute/' + state.challenge.publicId;
  await page.goto(fixture('challenge'));
  const link = page.getByRole('link', { name: 'Open public page' });
  await expect(link).toHaveAttribute('href', '/contribute/' + state.challenge.publicId);
  state.challenge.contentAvailability = 'unavailable';
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Challenge content unavailable' })).toBeVisible();
  await expect(link).toHaveCount(0);
});
test('synthetic operational home keeps round, overlapping windows and explicit OBS selection independent and read-only', async ({
  page,
}) => {
  const state = await scenario(page);
  state.activeRound = true;
  state.overlappingWindows = true;
  state.second.contentAvailability = 'unavailable';
  state.second.terms.text = 'Hidden source text';
  state.second.terms.goal.currency = 'USD';
  await page.goto(fixture('dashboard', '&displayId=' + ids.other));
  // The running round opens full screen on the dashboard and is pinned to the URL; the other
  // dashboard cards step aside until it ends.
  const collection = page.getByRole('region', { name: 'Collection', exact: true });
  const live = page.getByRole('region', { name: /^Live challenge/ });
  const obs = page.getByRole('region', { name: 'Stream overlay' });
  await expect(collection.getByRole('heading', { name: 'Connecting to your chat' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp('round=' + ids.round));
  await expect(page.getByRole('region', { name: 'Stream readiness' })).toHaveCount(0);
  await expect(live).toHaveCount(0);
  // Without a running round, the cards come back.
  state.activeRound = false;
  await page.goto(fixture('dashboard', '&displayId=' + ids.other));
  await expect(page.getByRole('region', { name: 'Stream readiness' })).toBeVisible();
  // Every open window keeps its own card, currency and restriction.
  await expect(live.getByRole('article')).toHaveCount(2);
  await expect(live.getByText('Challenge content unavailable')).toBeVisible();
  await expect(page.getByText('Hidden source text')).toHaveCount(0);
  await expect(live.getByText(/^Goal \$/)).toBeVisible();
  await expect(obs.getByRole('link', { name: 'Open displayed challenge' })).toHaveAttribute(
    'href',
    '/challenges/' + ids.other,
  );
  await expect(
    page.getByRole('region', { name: 'Stream readiness' }).getByText('Payments', { exact: true }),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/displayId=/);
  await expect(obs.getByRole('link', { name: 'Open displayed challenge' })).toBeVisible();
  state.windowsClosed = true;
  state.displayUnavailable = true;
  await live.getByRole('button', { name: 'Check funding' }).click();
  await expect(live).toHaveCount(0);
  await obs.getByRole('button', { name: 'Check OBS settings' }).click();
  await expect(obs.getByText('Unavailable', { exact: true })).toBeVisible();
  await expect(obs.getByRole('link', { name: 'Open displayed challenge' })).toHaveCount(0);
  // A failed round check keeps the problem in place instead of showing stale status.
  state.readFailure = true;
  await collection.getByRole('button', { name: 'Check status' }).click();
  await expect(collection.getByRole('alert')).toBeVisible();
  expect(state.writes).toEqual([]);
});
test('synthetic dashboard keeps exact currency rows, unknown adjustments and audience separate', async ({
  page,
}) => {
  await scenario(page);
  await page.goto(fixture('insights'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('90071992547409.93 EUR').first()).toBeVisible();
  await page.getByRole('button', { name: 'USD', exact: true }).click();
  await expect(page.getByText('10.07 USD').first()).toBeVisible();
  await expect(page.getByText('(today so far)', { exact: false })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Contributions per day', exact: true }),
  ).toBeVisible();
  // Every bucket is also readable as a table, not only as bars.
  await expect(page.locator('table', { hasText: 'Contributions per day in USD' })).toContainText(
    '10.07 USD',
  );
  await expect(page.getByText('Refunded contributions')).toHaveCount(0);
  await expect(page.getByText('Reversed contributions')).toHaveCount(0);
  await expect(page.getByText('All broadcasts', { exact: true })).toBeVisible();
  await capture(page, 'dashboard');
});
test('synthetic reporting sends presets and custom civil dates through the URL', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture('insights'), { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: 'From accepted to completed', exact: true }),
  ).toBeVisible();
  // Presets count whole days back from today in the reporting time zone (UTC here).
  await page.getByRole('button', { name: '7 days', exact: true }).click();
  const today = new Date().toISOString().slice(0, 10);
  const weekAgo = new Date(Date.parse(today) - 6 * 86_400_000).toISOString().slice(0, 10);
  await expect.poll(() => state.summaryQueries.at(-1)).toContain('fromDate=' + weekAgo);
  expect(state.summaryQueries.at(-1)).toContain('throughDate=' + today);
  await expect(page.getByRole('button', { name: '7 days', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  await page.getByLabel('From', { exact: true }).fill('2026-03-29');
  await page.getByLabel('To', { exact: true }).fill('2026-03-29');
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await expect(page).toHaveURL(/fromDate=2026-03-29&throughDate=2026-03-29/);
  await expect(page.locator('[role="tooltip"]', { hasText: 'Server interval' })).toContainText(
    '2026-03-28T23:00:00.000Z to 2026-03-29T22:00:00.000Z',
  );
  expect(state.summaryQueries.at(-1)).toContain('timeZone=UTC');
});
test('synthetic owned stream selection applies at once and unavailable samples are not zero', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture('insights'), { waitUntil: 'domcontentloaded' });
  await page.getByText('All broadcasts', { exact: true }).click();
  await page.getByRole('combobox', { name: /Reporting broadcast/ }).selectOption(ids.broadcast);
  await expect(page).toHaveURL(new RegExp('broadcastId=' + ids.broadcast));
  await expect(page.getByRole('heading', { name: 'Broadcast summary', exact: true })).toBeVisible();
  await expect(page.getByText(/viewers right now/)).toHaveCount(0);
  await expect(page.getByText('Broadcast totals are unavailable.', { exact: true })).toBeVisible();
  await page.getByText('One broadcast', { exact: true }).click();
  await page.getByRole('button', { name: 'Show all broadcasts', exact: true }).click();
  await expect.poll(() => state.summaryQueries.at(-1)).not.toContain('broadcastId=');
  await expect(page.getByRole('heading', { name: 'Broadcast summary', exact: true })).toHaveCount(
    0,
  );
});
test('synthetic history fills a page from several server pages and links to each challenge', async ({
  page,
}) => {
  await scenario(page, { partial: true });
  await page.goto(fixture('history'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Past challenges', exact: true })).toBeVisible();
  // The server returns one challenge per page; History keeps loading until its page is full.
  const rows = page.locator('.challenges-board__past-row');
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole('navigation', { name: 'Past challenge pages' })).toHaveCount(0);
  await expect(rows.first().locator('.challenges-board__past-link')).toHaveAttribute(
    'href',
    /^\/challenges\/[0-9a-f-]{36}$/,
  );
  await capture(page, 'history');
});
test('synthetic goal recognition never declares completion automatically', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Declare completion', exact: true })).toBeEnabled();
  expect(state.declarations).toHaveLength(0);
  await capture(page, 'challenge');
});
for (const provider of ['twitch', 'youtube', 'kick'] as const)
  test(`synthetic ${provider} completion confirms immutable original-stream terms and reconciles the projection`, async ({
    page,
  }) => {
    const state = await scenario(page);
    state.challenge.stream.provider = provider;
    await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
    await openDeclaration(page);
    await expect(page.getByRole('checkbox', { name: consent, exact: true })).not.toBeChecked();
    await expect(
      page.getByRole('button', { name: 'Mark as completed', exact: true }),
    ).toBeDisabled();
    expect(state.declarations).toHaveLength(0);
    await page.getByRole('checkbox', { name: consent, exact: true }).check();
    if (process.env.F05_CAPTURE_DIR)
      await page.screenshot({
        path: `${process.env.F05_CAPTURE_DIR}/declaration-${test.info().project.name}.png`,
        fullPage: true,
      });
    await page.getByRole('button', { name: 'Mark as completed', exact: true }).click();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(
      page.getByText('Your completion declaration was recorded', { exact: false }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Declare completion', exact: true })).toHaveCount(
      0,
    );
    expect(state.declarations).toHaveLength(1);
    expect(state.declarations[0].body).toEqual({ expectedVersion: 1, termsVersion: ids.terms });
  });
test('synthetic continuation uses authority revision while keeping expected performance version one', async ({
  page,
}) => {
  const state = await scenario(page);
  state.challenge.version = 2;
  state.challenge.performanceAuthority = {
    version: 1,
    revision: 1,
    authorizationId: ids.other,
    originalBroadcastId: ids.broadcast,
    broadcastId: ids.round,
  };
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await openDeclaration(page);
  await page
    .getByRole('checkbox', {
      name: 'I did this challenge live, on the stream it continued to.',
      exact: true,
    })
    .check();
  await page.getByRole('button', { name: 'Mark as completed', exact: true }).click();
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(
    page.getByText('Your completion declaration was recorded', { exact: false }),
  ).toBeVisible();
  expect(state.declarations[0].body).toEqual({
    expectedVersion: 1,
    termsVersion: ids.terms,
    expectedPerformanceRevision: 1,
  });
});
test('synthetic uncertain declaration keeps the same body and key for deliberate replay', async ({
  page,
}) => {
  let calls = 0;
  const state = await scenario(page, {
    declare: async (route) => {
      if (++calls === 1) await route.abort('failed');
      else await json(route, declarationFixture(), 200);
    },
  });
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await openDeclaration(page);
  await page.getByRole('checkbox', { name: consent, exact: true }).check();
  await page.getByRole('button', { name: 'Mark as completed', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(state.declarations).toHaveLength(1);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(
    page.getByText('Your completion declaration was recorded', { exact: false }),
  ).toBeVisible();
  expect(state.declarations[1]).toEqual(state.declarations[0]);
});
test('synthetic stale terms require a refreshed confirmation instead of automatic replay', async ({
  page,
}) => {
  const state = await scenario(page, {
    declare: async (route) => {
      state.challenge.terms.version = ids.other;
      await json(route, failure('TERMS_CHANGED'), 409);
    },
  });
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await openDeclaration(page);
  await page.getByRole('checkbox', { name: consent, exact: true }).check();
  await page.getByRole('button', { name: 'Mark as completed', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('The challenge terms changed.');
  await expect(page.getByRole('button', { name: 'Mark as completed', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await openDeclaration(page);
  await expect(page.getByRole('checkbox', { name: consent, exact: true })).not.toBeChecked();
  expect(state.declarations).toHaveLength(1);
});
test('synthetic unfunded and restricted challenges never offer a declaration', async ({ page }) => {
  const state = await scenario(page);
  state.challenge.funding.state = 'pending';
  state.challenge.performance.state = 'awaiting_funding';
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Funding', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Declare completion', exact: true })).toHaveCount(
    0,
  );
  state.challenge.contentAvailability = 'unavailable';
  state.challenge.terms.text = null;
  state.challenge.authors = [];
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: 'Challenge content unavailable', exact: true }),
  ).toBeVisible();
  expect(state.declarations).toHaveLength(0);
});
test('synthetic analytics distinguishes unavailable, zero, partial counts and current audience', async ({
  page,
}) => {
  await scenario(page);
  await page.goto(fixture('analytics'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('No accepted challenge is associated', { exact: false })).toHaveCount(
    0,
  );
  await expect(page.getByText('Partial capture', { exact: false })).toBeVisible();
  await expect(page.getByText('2 · Partial', { exact: true })).toBeVisible();
  await expect(page.getByText('This is not historical audience', { exact: false })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'View accepted challenge', exact: true }),
  ).toHaveAttribute('href', '/challenges/' + ids.challenge);
  await capture(page, 'analytics');
});
test('synthetic reporting expiry hides private content and invalid paths never become resource reads', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('button', { name: 'Declare completion', exact: true })).toBeVisible();
  state.expired = true;
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await expect(
    page.getByRole('heading', { name: 'Connect your stream to Darve', exact: true }),
  ).toBeVisible();
});
test('synthetic invalid reporting resource is rejected without transport', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(base + '?view=challenge&challengeId=not-a-uuid', {
    waitUntil: 'domcontentloaded',
  });
  await expect(page.getByRole('alert')).toBeVisible();
  expect(state.reads).toHaveLength(0);
});
test('synthetic reporting and declaration support 320px reflow, reduced motion, axe and focus return', async ({
  page,
}) => {
  await scenario(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(fixture('dashboard'), { waitUntil: 'domcontentloaded' });
  await expect(page.getByText('90071992547409.93 EUR', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto(fixture('challenge'), { waitUntil: 'domcontentloaded' });
  await openDeclaration(page);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Declare completion', exact: true })).toBeFocused();
});
