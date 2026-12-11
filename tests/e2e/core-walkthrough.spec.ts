import { test, expect, type Locator, type Page, type Route } from '@playwright/test';
import { signOut, muteWorkspaceAlerts } from './workspace-session';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
  dashboardFixture,
  syntheticReportingSession,
} from '../../src/services/reporting/fixture.test-helper';
import { displayId, grantId, makeFrame } from '../../src/services/realtime/fixtures.test-support';

// These cases exercise real routes with synthetic HTTP. They do not qualify OAuth,
// seller consent, connected SQL, native OBS or the final F01-05 walkthrough.
const fixture = 'http://127.0.0.1:4175/tests/fixtures/creator.html?view=terms';
const api = 'http://127.0.0.1:3310';
const cors = {
  'access-control-allow-origin': 'http://127.0.0.1:4175',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'X-CSRF-Token,Content-Type',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};
const signedOut = { authenticated: false, user: null, expiresAt: null, csrfToken: null };
const terms = {
  documentId: 'synthetic',
  version: 'v1',
  classification: 'development',
  contentHash: 'a'.repeat(64),
  content: 'Synthetic local walkthrough terms. No real account or payment.',
};

const obsLink = 'http://127.0.0.1:4175/overlay/' + displayId + '#grant=' + 'd'.repeat(43);

async function scenario(page: Page, accepted = false) {
  const state = {
    accepted,
    signedIn: true,
    sessionUnavailable: false,
    displayName: syntheticReportingSession.user.displayName,
    receivingGate: null as Promise<void> | null,
    paypal: 'pending' as 'pending' | 'ready' | 'revoked',
    receivingUnavailable: false,
    paypalConflict: false,
    paypalExpired: false,
    paypalPreviousDeadline: new Date(Date.now() - 1_000).toISOString(),
    paypalRateLimit: false,
    stripeOnboarding: false,
    overlayExists: false,
    acceptGate: null as Promise<void> | null,
    wizardHandoff: false,
    stripeLink: false,
    stripeStuck: false,
    mutations: [] as string[],
    unexpected: [] as string[],
    errors: [] as string[],
  };
  page.on('pageerror', (error) => state.errors.push(error.name));
  const envelope = (data: unknown) => ({
    schemaVersion: 1,
    serverTime: new Date().toISOString(),
    data,
  });
  const reply = (route: Route, data: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
  const failure = () => ({
    schemaVersion: 1,
    serverTime: new Date().toISOString(),
    error: {
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Synthetic private diagnostic must not render.',
      requestId: 'synthetic-walkthrough',
      retryable: false,
      retryAfterSeconds: null,
      issues: [],
      refetch: null,
    },
  });
  await page.route(api + '/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (method !== 'GET') state.mutations.push(method + ' ' + path);
    if (path === '/api/session') {
      if (state.sessionUnavailable) return route.abort('failed');
      const session = structuredClone(syntheticReportingSession);
      session.user.displayName = state.displayName;
      if (!state.accepted)
        Object.assign(session.user.termsStatus, {
          status: 'required',
          acceptedVersion: null,
          acceptedAt: null,
        });
      return reply(route, state.signedIn ? session : signedOut);
    }
    if (path === '/api/terms/current') return reply(route, envelope(terms));
    if (path === '/api/terms/acceptance' && method === 'POST') {
      expect(request.headers()['x-csrf-token']).toBe(syntheticReportingSession.csrfToken);
      expect(request.postDataJSON()).toEqual({
        documentId: terms.documentId,
        version: terms.version,
        contentHash: terms.contentHash,
        accepted: true,
      });
      await state.acceptGate;
      state.accepted = true;
      return reply(route, envelope(syntheticReportingSession.user.termsStatus));
    }
    if (path === '/api/session/logout' && method === 'POST') {
      state.signedIn = false;
      return route.fulfill({ status: 204, headers: cors });
    }
    if (path === '/api/auth/twitch/start' && method === 'POST')
      return reply(route, {
        authorizationUrl: 'https://id.twitch.tv/oauth2/authorize?fixture=1',
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      });
    if (
      state.wizardHandoff &&
      state.paypalConflict &&
      method === 'POST' &&
      path === '/api/payment-accounts/paypal/onboarding'
    ) {
      const body = failure();
      body.error.code = 'SETUP_SESSION_MISMATCH';
      return reply(route, body, 409);
    }
    if (
      state.paypalConflict &&
      method === 'POST' &&
      path === '/api/payment-accounts/paypal/reconcile'
    ) {
      expect(request.postDataJSON()).toEqual({ expectedVersion: 1 });
      state.paypalConflict = false;
      state.paypal = 'revoked';
    }
    if (
      state.wizardHandoff &&
      path === '/api/payment-accounts/paypal/onboarding' &&
      method === 'POST'
    ) {
      // The wizard links an existing seller account; PayPal reports its country.
      expect(request.postDataJSON()).toEqual({ shareDataConsent: true });
      state.paypal = 'pending';
      return reply(
        route,
        envelope({
          status: {
            environment: 'test',
            state: 'pending',
            version: 1,
            country: 'US',
            currencies: [],
            walletActive: false,
            cardsActive: false,
            observedAt: null,
            validUntil: null,
          },
          url: 'https://www.sandbox.paypal.com/bizsignup/partner/entry?fixture=1',
        }),
      );
    }
    if (
      state.stripeStuck &&
      path === '/api/payment-accounts/stripe/reconcile' &&
      method === 'POST'
    ) {
      expect(request.postDataJSON()).toEqual({ expectedVersion: 3 });
      state.stripeStuck = false;
      return route.fulfill({ status: 204 });
    }
    if (
      state.stripeLink &&
      path === '/api/payment-accounts/stripe/oauth/start' &&
      method === 'POST'
    ) {
      expect(request.postDataJSON()).toEqual({});
      return reply(route, {
        data: {
          state: 'authorization_required',
          nextAction: {
            type: 'redirect',
            url:
              'https://connect.stripe.com/oauth/authorize?fixture=1&redirect_uri=' +
              encodeURIComponent(api + '/api/payment-accounts/stripe/oauth/callback'),
          },
          expiresAt: new Date(Date.now() + 60000).toISOString(),
        },
      });
    }
    if (!state.signedIn) return reply(route, failure(), 401);
    if (
      state.paypalConflict &&
      method === 'POST' &&
      ['/api/payment-accounts/paypal/onboarding', '/api/payment-accounts/paypal/refresh'].includes(
        path,
      )
    ) {
      const body = failure();
      body.error.code = 'SETUP_SESSION_MISMATCH';
      return reply(route, body, 409);
    }
    if (
      path === '/api/connections' ||
      path === '/api/challenges' ||
      path === '/api/challenges/current'
    )
      return reply(route, envelope({ items: [], nextCursor: null }));
    const selection = { displayId, version: 1, roundId: null, challengeId: null };
    if (path === '/api/overlay-displays/current')
      return reply(route, envelope(state.overlayExists ? selection : null));
    if (path === '/api/overlay-grants/current' || path === '/api/overlay-grants') {
      const grant = {
        id: grantId,
        displayId,
        selection,
        expiresAt: null,
        presentationUrl: obsLink,
      };
      if (method === 'POST' && path === '/api/overlay-grants') {
        expect(request.postDataJSON()).toEqual({ ifMissing: true });
        state.overlayExists = true;
        return reply(route, envelope(grant), 201);
      }
      if (method === 'GET' && path === '/api/overlay-grants/current') {
        if (state.overlayExists) return reply(route, envelope(grant));
        const body = failure();
        body.error.code = 'RESOURCE_NOT_FOUND';
        return reply(route, body, 404);
      }
    }
    if (path === '/api/rounds/current') return reply(route, envelope(null));
    if (path === '/api/dashboard/summary') {
      const summary = dashboardFixture();
      summary.period.timeZone = new URL(request.url()).searchParams.get('timeZone')!;
      const params = new URL(request.url()).searchParams;
      if (params.has('fromDate'))
        Object.assign(summary.period, {
          fromDate: params.get('fromDate')!,
          throughDate: params.get('throughDate')!,
        });
      summary.history = {
        acceptedChallenges: 0,
        historicallyFundedChallenges: 0,
        streamerDeclaredCompletions: 0,
        contributionsByCurrency: [],
      };
      summary.recentActivity = { items: [], hasMore: false };
      return reply(route, envelope(summary));
    }
    if (['/api/templates', '/api/template-entitlements'].includes(path))
      return reply(route, envelope({ templates: [] }));
    if (path === '/api/template-preferences')
      return reply(
        route,
        envelope({
          revision: 1,
          templateId: 'standalone',
          assetVersion: 1,
          available: true,
          renderer: { key: 'standalone', hash: null },
        }),
      );
    if (path === '/api/overlay-preferences')
      return reply(route, {
        schemaVersion: 2,
        serverTime: new Date().toISOString(),
        data: makeFrame(2).data.preferences,
      });
    if (path === '/api/payment-accounts/paypal/refresh' && method === 'POST') {
      if (state.paypalRateLimit) return reply(route, failure(), 429);
      state.paypalExpired = false;
      state.paypal = 'ready';
    }
    if (
      [
        '/api/payment-accounts/stripe',
        '/api/payment-accounts/stripe/refresh',
        '/api/payment-accounts/paypal',
        '/api/payment-accounts/paypal/refresh',
        '/api/payment-accounts/paypal/reconcile',
      ].includes(path)
    ) {
      if (state.receivingGate) await state.receivingGate;
      if (state.receivingUnavailable) return reply(route, failure(), 503);
      const stripe = path.includes('/stripe');
      const ready = !stripe && state.paypal === 'ready';
      return reply(
        route,
        envelope({
          environment: 'test',
          state: stripe
            ? state.stripeStuck
              ? 'reconciliation_required'
              : state.stripeLink
                ? 'not_connected'
                : state.stripeOnboarding
                  ? 'restricted'
                  : 'unconfigured'
            : state.paypalExpired
              ? 'unavailable'
              : state.paypal,
          version:
            stripe && state.stripeStuck
              ? 3
              : stripe && !state.stripeOnboarding
                ? null
                : ready
                  ? 2
                  : 1,
          country: stripe && !state.stripeOnboarding ? null : 'US',
          ...(stripe && state.stripeOnboarding
            ? { onboardingRequired: true, accountLabel: 'acct_…4F2a' }
            : {}),
          ...(ready &&
          path === '/api/payment-accounts/paypal' &&
          url.searchParams.get('details') === '1'
            ? { accountName: 'Avery Draws', accountLabel: '…H5HW' }
            : {}),
          currencies: ready ? ['USD'] : [],
          observedAt: ready ? new Date().toISOString() : null,
          validUntil: ready
            ? state.paypalExpired
              ? state.paypalPreviousDeadline
              : new Date(Date.now() + 60_000).toISOString()
            : null,
          ...(stripe ? {} : { walletActive: ready, cardsActive: false }),
        }),
      );
    }
    state.unexpected.push(method + ' ' + path);
    return reply(route, failure(), 404);
  });
  await muteWorkspaceAlerts(page);
  return state;
}

// Phones show three tabs under their own names; the other pages sit in More.
const mobileTabs: Record<string, string> = {
  Dashboard: 'Live',
  History: 'History',
};

async function navigate(page: Page, label: string, heading: string) {
  const press = async (target: Locator) => {
    await target.focus();
    await page.keyboard.press('Enter');
  };
  if (label === 'Account') {
    await press(page.getByRole('button', { name: 'Account menu' }));
    await press(page.getByRole('menuitem', { name: 'Account', exact: true }));
  } else if (label === 'Setup guide') {
    // The setup guide left the menu; the dashboard links to it.
    const guide = page.getByRole('main').getByRole('link', { name: 'Setup guide', exact: true });
    if (!(await guide.count())) await navigate(page, 'Dashboard', 'Dashboard');
    await press(guide);
  } else {
    const sidebar = page.getByRole('navigation', { name: 'Workspace' });
    await expect(sidebar.or(page.getByRole('navigation', { name: 'Primary' }))).toBeVisible();
    if (await sidebar.isVisible()) {
      await press(sidebar.getByRole('link', { name: label, exact: true }));
    } else if (mobileTabs[label]) {
      await press(
        page
          .getByRole('navigation', { name: 'Primary' })
          .getByRole('link', { name: mobileTabs[label], exact: true }),
      );
    } else {
      await press(page.getByRole('button', { name: 'More', exact: true }));
      await press(
        page.getByRole('dialog', { name: 'More' }).getByRole('link', { name: label, exact: true }),
      );
    }
  }
  // The dashboard's page heading greets the creator by name when one is known.
  const pageHeading =
    heading === 'Dashboard'
      ? page.getByRole('heading', { level: 1, name: /^(Welcome back, .+\.|Dashboard)$/ })
      : page.getByRole('heading', { name: heading, exact: true });
  await expect(pageHeading).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('main')).toBeFocused();
  const title = await pageHeading.boundingBox();
  const header = page.locator('.workspace-topbar');
  if (await header.count()) {
    const box = (await header.boundingBox())!;
    expect(title!.y).toBeGreaterThanOrEqual(box.y + box.height);
  }
}

async function audit(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
}

async function capture(page: Page, name: string, project: string) {
  if (!process.env.F01_CAPTURE_DIR) return;
  await mkdir(process.env.F01_CAPTURE_DIR, { recursive: true });
  await page.getByRole('main').focus();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: join(process.env.F01_CAPTURE_DIR, name + '-' + project + '.png'),
    fullPage: true,
  });
}

test('synthetic core walkthrough covers terms, setup, Account, Connections and empty workspaces with keyboard navigation and sign-out', async ({
  page,
}, info) => {
  const state = await scenario(page);
  if (info.project.name.startsWith('mobile'))
    await page.setViewportSize({ width: 320, height: 851 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(fixture);
  const accept = page.getByRole('button', { name: 'Accept and continue' });
  await expect(accept).toBeDisabled();
  await page.getByRole('checkbox', { name: /I have read and accept/ }).check();
  await accept.click();
  await expect(page.getByText('You have accepted this version.')).toBeVisible();
  for (const [label, heading] of [
    ['Dashboard', 'Dashboard'],
    ['Setup guide', 'Overlay (OBS / Streamlabs)'],
    ['Account', 'Account settings'],
    ['Connections', 'Your streaming accounts'],
    ['Payouts', 'Payout settings'],
    ['Overlay', 'Design & position'],
    ['History', 'Past challenges'],
  ]) {
    await navigate(page, label, heading);
    await audit(page);
    if (label === 'Overlay')
      await expect(
        page.getByRole('button', { name: 'OBS link settings', exact: true }),
      ).toBeEnabled();
    await capture(page, label.toLowerCase().replaceAll(' ', '-'), info.project.name);
    if (label === 'Setup guide') await page.goBack();
  }
  await signOut(page);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { level: 1, name: /PAID/ })).toBeVisible();
  await expect(page.getByText('Synthetic reporting creator', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Past challenges' })).toHaveCount(0);
  expect(state.mutations).toEqual(['POST /api/terms/acceptance', 'POST /api/session/logout']);
  expect(state.unexpected).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('synthetic long pages keep navigation in reach and full profile names available', async ({
  page,
}, info) => {
  const state = await scenario(page, true);
  state.displayName = 'SyntheticCreator' + 'LongUnbrokenName'.repeat(12);
  const mobile = info.project.name.startsWith('mobile');
  await page.setViewportSize({ width: mobile ? 320 : 1280, height: 720 });
  await page.goto(fixture);
  await navigate(page, 'Account', 'Account settings');
  await expect(page.getByRole('definition').filter({ hasText: state.displayName })).toBeVisible();
  expect((await page.locator('.workspace-topbar').boundingBox())!.height).toBeLessThanOrEqual(180);
  await audit(page);
  await capture(page, 'account-long-name', info.project.name);
  await navigate(page, 'Dashboard', 'Dashboard');
  await expect(page.getByRole('heading', { name: 'Stream readiness', exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
  if (mobile) {
    await expect(page.getByRole('button', { name: 'More', exact: true })).toBeInViewport();
  } else {
    const sidebar = page.locator('.workspace-sidebar');
    await expect(sidebar).toBeInViewport();
    expect((await sidebar.boundingBox())!.height).toBeLessThanOrEqual(720);
    const supportLink = sidebar.getByRole('link', { name: 'Support', exact: true });
    await supportLink.focus();
    await expect(supportLink).toBeInViewport();
  }
  if (process.env.F01_CAPTURE_DIR)
    await page.screenshot({
      path: join(process.env.F01_CAPTURE_DIR, 'navigation-scrolled-' + info.project.name + '.png'),
    });
  await navigate(page, 'Account', 'Account settings');
  await audit(page);
  expect(state.mutations).toEqual([]);
  expect(state.unexpected).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('synthetic receiving loading remains read-only and becomes usable only after its status response', async ({
  page,
}, info) => {
  const state = await scenario(page, true);
  let resume!: () => void;
  state.receivingGate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  state.paypal = 'ready';
  try {
    await page.goto(fixture);
    await navigate(page, 'Payouts', 'Payout settings');
    const paypal = page.getByRole('region', { name: 'PayPal', exact: true });
    await expect(paypal.getByText('Checking', { exact: true })).toBeVisible();
    await expect(paypal.getByRole('button', { name: 'Refresh status' })).toBeDisabled();
    await expect(paypal.getByRole('button', { name: 'Verify', exact: true })).toHaveCount(0);
    await expect(paypal.getByRole('button', { name: 'More actions' })).toHaveCount(0);
    await audit(page);
    await capture(page, 'payout-loading', info.project.name);
    state.receivingGate = null;
    resume();
    await expect(paypal.getByText('Ready', { exact: true })).toBeVisible();
    await expect(paypal.locator('dd').getByText('Avery Draws', { exact: true })).toBeVisible();
    await expect(paypal.getByRole('button', { name: 'Check with PayPal' })).toBeEnabled();
    await expect(paypal.getByText('Receiving confirmed by PayPal')).toBeVisible();
    const more = paypal.getByRole('button', { name: 'More actions' });
    await more.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(
      paypal.getByRole('button', { name: 'Disconnect PayPal', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    const review = page.getByRole('dialog', { name: 'Disconnect PayPal' });
    await expect(review.getByRole('button', { name: 'Disconnect', exact: true })).toBeDisabled();
    await review.getByRole('checkbox', { name: /Yes, disconnect/ }).focus();
    await page.keyboard.press('Space');
    await expect(review.getByRole('button', { name: 'Disconnect', exact: true })).toBeEnabled();
    await page.keyboard.press('Escape');
    await expect(review).toHaveCount(0);
    await expect(more).toBeFocused();
    expect(state.mutations).toEqual([]);
    expect(state.unexpected).toEqual([]);
    expect(state.errors).toEqual([]);
  } finally {
    resume();
  }
});

test('synthetic cross-screen session uncertainty removes private setup and cannot reuse it on another account route', async ({
  page,
}) => {
  const state = await scenario(page, true);
  await page.goto(fixture);
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=welcome'));
  await expect(page.getByRole('heading', { name: 'Welcome to Darve' })).toBeVisible();
  state.sessionUnavailable = true;
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=welcome'));
  await expect(
    page.getByRole('heading', { name: 'Your session could not be checked' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Welcome to Darve' })).toHaveCount(0);
  await expect(page.getByText('Synthetic reporting creator', { exact: false })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page
    .getByRole('dialog', { name: 'Explore Darve' })
    .getByRole('link', { name: 'Account settings', exact: true })
    .click();
  await expect(page).toHaveURL('http://127.0.0.1:4175/account');
  await expect(
    page.getByRole('heading', { name: 'Your session could not be checked' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account settings', exact: true })).toHaveCount(0);
  state.sessionUnavailable = false;
  state.signedIn = false;
  await page.getByRole('main').getByRole('button', { name: 'Check session', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Connect your stream to Darve' })).toBeVisible();
  expect(state.mutations).toEqual([]);
  expect(state.unexpected).toEqual([]);
  expect(state.errors).toEqual([]);
});

test('synthetic core navigation preserves pending, verified and revoked receiving boundaries and hides stale status on failure', async ({
  page,
}) => {
  const state = await scenario(page, true);
  await page.goto(fixture);
  await navigate(page, 'Payouts', 'Payout settings');
  const paypal = page.getByRole('region', { name: 'PayPal', exact: true });
  // A started PayPal setup is checked with PayPal as soon as the page opens.
  await expect(paypal.getByText('Ready', { exact: true })).toBeVisible();
  await navigate(page, 'Setup guide', 'Overlay (OBS / Streamlabs)');
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('button', { name: 'PayPal connected' })).toBeDisabled();
  state.paypal = 'revoked';
  await page.goto(fixture.replace('view=terms', 'view=payouts'));
  await expect(paypal.getByText('Disconnected', { exact: true })).toBeVisible();
  await expect(paypal.getByRole('button', { name: 'Connect PayPal', exact: true })).toBeVisible();
  state.receivingUnavailable = true;
  await paypal.getByRole('button', { name: 'Refresh status' }).click();
  await expect(paypal.getByText('Unavailable', { exact: true })).toBeVisible();
  await expect(paypal.getByRole('button', { name: 'Connect PayPal', exact: true })).toHaveCount(0);
  await expect(page.getByText('Synthetic private diagnostic must not render.')).toHaveCount(0);
  expect(state.mutations).toEqual(['POST /api/payment-accounts/paypal/refresh']);
  expect(state.unexpected).toEqual([]);
  expect(state.errors).toEqual([]);
});
test('payout shows connected accounts, checks expired verification and explains rate limiting', async ({
  page,
}) => {
  const state = await scenario(page, true);
  state.stripeOnboarding = true;
  state.paypal = 'ready';
  state.paypalExpired = true;
  state.paypalRateLimit = true;
  await page.goto(fixture);
  await navigate(page, 'Payouts', 'Payout settings');
  const stripe = page.getByRole('region', { name: 'Stripe', exact: true });
  await expect(stripe.getByText('Details needed', { exact: true })).toBeVisible();
  await expect(stripe.locator('dd').getByText('acct_…4F2a', { exact: true })).toBeVisible();
  await expect(stripe.getByRole('button', { name: 'Finish setup on Stripe' })).toBeVisible();
  const paypal = page.getByRole('region', { name: 'PayPal', exact: true });
  await expect(paypal.getByText('Ready', { exact: true })).toBeVisible();
  await expect(paypal.locator('dd time')).toBeVisible();
  await expect(paypal.getByRole('link', { name: 'Open PayPal' })).toHaveAttribute(
    'target',
    '_blank',
  );
  await expect.poll(() => state.mutations).toContain('POST /api/payment-accounts/paypal/refresh');
  await paypal.getByRole('button', { name: 'Check with PayPal' }).click();
  await expect(paypal.getByRole('alert')).toContainText('Too many attempts — wait a minute.');
  expect(state.unexpected).toEqual([]);
});
test('payout keeps a verified account verified without re-checking the provider every window', async ({
  page,
}) => {
  await page.clock.install();
  const state = await scenario(page, true);
  state.paypal = 'ready';
  await page.goto(fixture);
  await navigate(page, 'Payouts', 'Payout settings');
  const paypal = page.getByRole('region', { name: 'PayPal', exact: true });
  await expect(paypal.getByText('Ready', { exact: true }).first()).toBeVisible();
  // Well past the server's short verification window: no automatic provider calls, no flip.
  await page.clock.runFor(3 * 60_000);
  await expect(paypal.getByText('Ready', { exact: true }).first()).toBeVisible();
  await expect(paypal.locator('dd time')).toBeVisible();
  expect(state.mutations).toEqual([]);
  expect(state.unexpected).toEqual([]);
});
test('signed-out dashboard deep link resumes after provider sign-in', async ({ page }) => {
  const state = await scenario(page, true);
  state.signedIn = false;
  await page.route('https://id.twitch.tv/oauth2/authorize?*', async (route) => {
    state.signedIn = true;
    await route.fulfill({
      status: 302,
      headers: { location: 'http://127.0.0.1:4175/tests/fixtures/creator.html?view=oauth-return' },
    });
  });
  await page.goto(fixture.replace('view=terms', 'view=dashboard&timeZone=UTC'));
  await expect(page.getByRole('heading', { name: 'Connect your stream to Darve' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/dashboard?timeZone=UTC');
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue with Twitch' }).click();
  await expect(page).toHaveURL('http://127.0.0.1:4175/dashboard?timeZone=UTC');
  await expect(
    page.getByRole('heading', { level: 1, name: /^(Welcome back, .+\.|Dashboard)$/ }),
  ).toBeVisible();
});

test('pending PayPal setup conflict keeps the creator authenticated', async ({ page }) => {
  const state = await scenario(page, true);
  state.paypalConflict = true;
  await page.goto(fixture.replace('view=terms', 'view=dashboard'));
  await navigate(page, 'Payouts', 'Payout settings');
  const paypal = page.getByRole('region', { name: 'PayPal', exact: true });
  await paypal.getByRole('button', { name: 'Check with PayPal' }).click();
  await expect(
    page.getByRole('alert').getByText(/This PayPal setup started in another sign-in session/),
  ).toBeVisible();
  // A setup with no account yet offers to continue it or start again, like Stripe.
  await expect(paypal.getByText('Waiting for PayPal', { exact: true })).toBeVisible();
  await expect(paypal.getByRole('button', { name: 'Start again' })).toBeVisible();
  await paypal.getByRole('button', { name: 'Continue on PayPal' }).click();
  await page.getByRole('checkbox', { name: /I agree/ }).press('Space');
  await page.getByRole('button', { name: 'Continue to PayPal' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText(
    /This PayPal setup started in another sign-in session/,
  );
  await expect(page.getByText(/Your session expired/)).toHaveCount(0);
});
test('a Stripe link returning with an account in use explains it once', async ({ page }) => {
  await scenario(page, true);
  await page.goto(fixture.replace('view=terms', 'view=payouts') + '#stripe-account-in-use');
  await expect(
    page.getByRole('status').filter({ hasText: /belongs to another Darve account/ }),
  ).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
});
for (const [view, path] of [
  ['collection', '/collection'],
  ['account', '/account'],
  ['payouts', '/account/payments'],
  ['obs', '/obs'],
  ['coins', '/coins'],
  ['templates', '/templates'],
  ['support', '/support'],
] as const) {
  test(
    'signed-out ' + path + ' waits for sign-in before opening private content',
    async ({ page }) => {
      const state = await scenario(page, true);
      state.signedIn = false;
      const privateReads: string[] = [];
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin === api && url.pathname !== '/api/session') privateReads.push(url.pathname);
      });
      await page.goto(fixture.replace('view=terms', 'view=' + view));
      await expect(
        page.getByRole('heading', { name: 'Connect your stream to Darve' }),
      ).toBeVisible();
      expect(new URL(page.url()).searchParams.get('returnTo')).toBe(path);
      await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
      expect(privateReads).toEqual([]);
    },
  );
}

test('wizard redirects signed-out visitors and resumes the requested step after OAuth', async ({
  page,
}) => {
  const state = await scenario(page, true);
  state.signedIn = false;
  await page.route('https://id.twitch.tv/oauth2/authorize?*', async (route) => {
    state.signedIn = true;
    await route.fulfill({
      status: 302,
      headers: { location: fixture.replace('view=terms', 'view=oauth-return') },
    });
  });
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=welcome'));
  await expect(page).toHaveURL(/\/authorize\?/);
  expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/wizard?step=welcome');
  await page.getByRole('button', { name: 'Continue with Twitch' }).click();
  await expect(page).toHaveURL(/\/wizard\?step=welcome/);
  await expect(page.getByRole('heading', { name: 'Welcome to Darve' })).toBeVisible();
});

test('a provider chosen in the landing menu starts its sign-in once and leaves the address', async ({
  page,
}) => {
  const state = await scenario(page, true);
  state.signedIn = false;
  let providerVisits = 0;
  await page.route('https://id.twitch.tv/oauth2/authorize?*', async (route) => {
    providerVisits += 1;
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Twitch</title>' });
  });
  await page.goto('about:blank');
  await page.goto(fixture.replace('view=terms', 'view=authorize&provider=twitch'));
  await expect(page).toHaveTitle('Twitch');
  expect(providerVisits).toBe(1);
  // The sign-in page was replaced by the provider's, so Back returns to the page before it.
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
  expect(providerVisits).toBe(1);
});

test('wizard gates terms, issues one overlay, skips payouts and audits every step', async ({
  page,
}, info) => {
  const mobile = info.project.name.startsWith('mobile');
  await page.setViewportSize({ width: mobile ? 375 : 1280, height: 820 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const state = await scenario(page);
  state.paypal = 'revoked';
  let accept!: () => void;
  state.acceptGate = new Promise<void>((resolve) => {
    accept = resolve;
  });
  try {
    await page.goto(
      fixture.replace('view=terms', 'view=onboarding&step=payouts&oauth_result=success'),
    );
    await expect(page).toHaveURL(/\/wizard\?step=terms&oauth_result=success/);
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Welcome to Darve' })).toBeVisible();
    await audit(page);

    await page.getByRole('button', { name: 'Begin setup' }).click();
    const next = page.getByRole('button', { name: 'Continue', exact: true });
    await expect(next).toBeDisabled();
    await expect(page.getByRole('link', { name: /Terms of Service/ })).toHaveAttribute(
      'href',
      '/terms',
    );
    await audit(page);
    await page.getByRole('checkbox', { name: /I.ve read the Terms of Service/ }).check();
    await next.click();
    await expect(next).toBeDisabled();
    accept();

    const issue = page.getByRole('button', { name: 'Create overlay URL' });
    await expect(issue).toBeEnabled();
    await audit(page);
    await issue.click();
    await expect(page.getByRole('button', { name: 'Show URL' })).toBeVisible();
    await expect(page.getByLabel('Private browser-source URL')).toHaveAttribute('type', 'password');
    await next.click();

    await expect(page.getByRole('heading', { name: 'Connect payouts' })).toBeVisible();
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByLabel('Private browser-source URL')).toHaveValue(obsLink);
    await expect(issue).toHaveCount(0);
    await next.click();
    await expect(page.getByRole('button', { name: 'Link PayPal account' })).toBeEnabled();
    await expect(page.getByRole('checkbox', { name: /I consent/ })).toHaveCount(0);
    await audit(page);
    await page.getByRole('button', { name: 'Skip for now' }).click();

    await expect(page.getByRole('heading', { name: 'You’re ready' })).toBeVisible();
    const dashboard = page.getByRole('link', { name: 'Open dashboard' });
    await expect(dashboard).toHaveAttribute('href', '/dashboard');
    await audit(page);
    await dashboard.click();
    await expect(page).toHaveURL(/\/dashboard$/);
    expect(state.mutations).toEqual(['POST /api/terms/acceptance', 'POST /api/overlay-grants']);
    expect(state.errors).toEqual([]);
  } finally {
    accept();
  }
});

test('wizard shows the existing OBS link without issuing a grant', async ({ page }) => {
  const state = await scenario(page, true);
  state.overlayExists = true;
  await page.goto(fixture.replace('view=terms', 'view=onboarding&step=overlay'));

  const field = page.getByLabel('Private browser-source URL');
  await expect(field).toHaveValue(obsLink);
  await expect(field).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show URL' }).click();
  await expect(field).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide URL' }).click();
  await expect(field).toHaveAttribute('type', 'password');
  await expect(page.getByRole('button', { name: 'Copy', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Create overlay URL' })).toHaveCount(0);
  expect(state.mutations).toEqual([]);
});

test('wizard links PayPal in a new tab with one consent, then checks it on return', async ({
  page,
}) => {
  const state = await scenario(page, true);
  state.wizardHandoff = true;
  state.paypal = 'revoked';
  await page
    .context()
    .route('https://www.sandbox.paypal.com/bizsignup/partner/entry?*', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>PayPal</title>' }),
    );
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=payouts'));
  // The label stays the same for an unfinished link; consent appears only after choosing PayPal.
  await expect(page.getByRole('checkbox', { name: /I consent/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Link PayPal account' }).click();
  const proceed = page.getByRole('button', { name: 'Continue to PayPal' });
  await expect(proceed).toBeDisabled();
  await page.getByRole('checkbox', { name: /I consent/ }).check();
  const popup = page.waitForEvent('popup');
  await proceed.click();
  // PayPal opens in its own tab; the wizard stays put and says so.
  await expect(await popup).toHaveTitle('PayPal');
  await expect(page).toHaveURL(/step=payouts/);
  await expect(page.getByRole('status').filter({ hasText: /opened in a new tab/ })).toBeVisible();
  // Coming back to the wizard asks PayPal for the result; no return page is needed.
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button', { name: /PayPal connected/ })).toBeVisible();
  expect(state.mutations).toEqual([
    'POST /api/payment-accounts/paypal/onboarding',
    'POST /api/payment-accounts/paypal/refresh',
  ]);
});

test('wizard checks a PayPal link left pending by an earlier visit once', async ({ page }) => {
  const state = await scenario(page, true);
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=payouts'));
  await expect(page.getByRole('button', { name: /PayPal connected/ })).toBeVisible();
  expect(state.mutations).toEqual(['POST /api/payment-accounts/paypal/refresh']);
});

test('a Stripe link started in the wizard returns there with its reason', async ({ page }) => {
  await scenario(page, true);
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=payouts'));
  await expect(page.getByRole('heading', { name: 'Connect payouts' })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('darve-wizard-payout-return', '1'));
  await page.goto(fixture.replace('view=terms', 'view=payouts') + '#stripe-link-failed');
  await expect(page).toHaveURL(/\/wizard\?step=payouts$/);
  await expect(page.getByRole('status').filter({ hasText: /didn't finish/ })).toBeVisible();
});

test('wizard restarts a PayPal setup begun in an earlier sign-in, then links', async ({ page }) => {
  const state = await scenario(page, true);
  state.wizardHandoff = true;
  state.paypalConflict = true;
  state.paypal = 'revoked';
  let paypalVisits = 0;
  await page
    .context()
    .route('https://www.sandbox.paypal.com/bizsignup/partner/entry?*', (route) => {
      paypalVisits += 1;
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<title>PayPal</title>',
      });
    });
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=payouts'));
  await page.getByRole('button', { name: 'Link PayPal account' }).click();
  await page.getByRole('checkbox', { name: /I consent/ }).check();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Continue to PayPal' }).click();
  await expect(await popup).toHaveTitle('PayPal');
  expect(paypalVisits).toBe(1);
  expect(state.mutations).toEqual([
    'POST /api/payment-accounts/paypal/onboarding',
    'POST /api/payment-accounts/paypal/reconcile',
    'POST /api/payment-accounts/paypal/onboarding',
  ]);
});

test('wizard links an existing Stripe account in one click without asking for a country', async ({
  page,
}) => {
  const state = await scenario(page, true);
  state.stripeLink = true;
  state.paypal = 'revoked';
  let stripeVisits = 0;
  await page.context().route('https://connect.stripe.com/oauth/authorize?*', async (route) => {
    stripeVisits += 1;
    await route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Stripe</title>' });
  });
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=payouts'));
  await expect(page.getByText(/Already have Stripe or PayPal\? Link it here\./)).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Link Stripe account' }).click();
  await expect(await popup).toHaveTitle('Stripe');
  await expect(page).toHaveURL(/step=payouts/);
  expect(stripeVisits).toBe(1);
  expect(state.mutations).toEqual(['POST /api/payment-accounts/stripe/oauth/start']);
});

test('wizard checks a stuck Stripe link under the same label, then links', async ({ page }) => {
  const state = await scenario(page, true);
  state.stripeLink = true;
  state.stripeStuck = true;
  state.paypal = 'revoked';
  await page
    .context()
    .route('https://connect.stripe.com/oauth/authorize?*', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Stripe</title>' }),
    );
  await page.goto(fixture.replace('view=terms', 'view=wizard&step=payouts'));
  await expect(page.getByRole('link', { name: /payout settings/i })).toHaveCount(0);
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Link Stripe account' }).click();
  await expect(await popup).toHaveTitle('Stripe');
  expect(state.mutations).toEqual([
    'POST /api/payment-accounts/stripe/reconcile',
    'POST /api/payment-accounts/stripe/oauth/start',
  ]);
});
