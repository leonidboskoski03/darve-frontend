import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  reviewFixture,
  acceptancePolicyFixture,
  acceptedFixture,
  challengeFixture,
  reviewIds as ids,
} from '../../src/services/suggestions/fixture.test-helper';
import { syntheticSession } from '../../src/services/collection/fixture.test-helper';
import type {
  SuggestionPageResponseSchema,
  UncertainIdeaResponseSchema,
} from '../../src/services/contracts/index';
type UncertainIdea = ReturnType<typeof UncertainIdeaResponseSchema.parse>['data'];
type ReviewPage = ReturnType<typeof SuggestionPageResponseSchema.parse>['data'];
const fixture = `http://127.0.0.1:4175/tests/fixtures/creator.html?view=review&roundId=${ids.round}`;
const cors = {
  'access-control-allow-origin': 'http://127.0.0.1:4175',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'X-CSRF-Token,Content-Type,Idempotency-Key',
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
};
const envelope = (data: unknown) => ({
  schemaVersion: 1,
  serverTime: new Date().toISOString(),
  data,
});
const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: cors,
    body: JSON.stringify(body),
  });
const failure = (code: string) => ({
  schemaVersion: 1,
  serverTime: new Date().toISOString(),
  error: {
    code,
    message: 'private fixture message',
    requestId: 'synthetic-review',
    retryable: false,
    retryAfterSeconds: null,
    issues: [],
    refetch: null,
  },
});
async function scenario(
  page: Page,
  options: {
    partial?: boolean;
    uncertain?: UncertainIdea[];
    accept?: (route: Route) => Promise<void>;
    disposition?: (route: Route) => Promise<void>;
    policy?: unknown;
    /** Currencies the ready PayPal account receives; Stripe stays in setup. */
    paypalCurrencies?: string[];
  } = {},
) {
  const state: {
    data: ReviewPage;
    expired: boolean;
    accepts: { body: Record<string, unknown>; key: string | undefined }[];
    patches: unknown[];
    reads: number;
  } = { data: reviewFixture(), expired: false, accepts: [], patches: [], reads: 0 };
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
        state.expired
          ? { authenticated: false, csrfToken: null, user: null, expiresAt: null }
          : syntheticSession,
      );
      return;
    }
    if (state.expired) {
      await json(route, failure('SESSION_REQUIRED'), 401);
      return;
    }
    if (url.pathname.endsWith('/uncertain-ideas')) {
      await json(
        route,
        envelope({ roundId: ids.round, resultVersion: ids.result, items: options.uncertain ?? [] }),
      );
      return;
    }
    if (url.pathname.includes('/uncertain-ideas/') && url.pathname.endsWith('/decision')) {
      const item = options.uncertain?.find((i) => url.pathname.includes(i.id));
      if (!item) {
        await json(route, failure('RESOURCE_NOT_FOUND'), 404);
        return;
      }
      const body = request.postDataJSON() as {
        decision: 'allow' | 'skip';
        expectedVersion: number;
      };
      item.state = body.decision === 'allow' ? 'allowed' : 'skipped';
      item.version = 2;
      await json(route, envelope(item));
      return;
    }
    if (url.pathname.endsWith('/accept')) {
      state.accepts.push({
        body: request.postDataJSON() as Record<string, unknown>,
        key: request.headers()['idempotency-key'],
      });
      if (options.accept) await options.accept(route);
      else {
        state.data.items[0].selectedChallengeId = ids.challenge;
        await json(route, envelope(acceptedFixture()), 201);
      }
      return;
    }
    if (
      options.paypalCurrencies &&
      (url.pathname === '/api/payment-accounts/stripe' ||
        url.pathname === '/api/payment-accounts/paypal')
    ) {
      const paypal = url.pathname.endsWith('/paypal');
      await json(
        route,
        envelope({
          environment: 'test',
          state: paypal ? 'ready' : 'pending',
          version: 1,
          country: 'US',
          currencies: paypal ? options.paypalCurrencies : [],
          observedAt: paypal ? new Date().toISOString() : null,
          validUntil: paypal ? new Date(Date.now() + 3_600_000).toISOString() : null,
          ...(paypal ? { walletActive: true, cardsActive: true } : {}),
        }),
      );
      return;
    }
    if (url.pathname === '/api/rounds/acceptance-policy') {
      await json(
        route,
        envelope({
          policy: options.policy === undefined ? acceptancePolicyFixture() : options.policy,
        }),
      );
      return;
    }
    if (url.pathname.endsWith('/disposition')) {
      state.patches.push(request.postDataJSON());
      if (options.disposition) {
        await options.disposition(route);
        return;
      }
      const item = state.data.items.find((value) => url.pathname.includes(value.id))!;
      const body = request.postDataJSON() as { pinned: boolean; dismissed: boolean };
      item.pinned = body.pinned;
      item.dismissed = body.dismissed;
      item.version++;
      await json(route, envelope(item));
      return;
    }
    if (url.pathname === '/api/challenges/' + ids.challenge) {
      await json(route, challengeFixture());
      return;
    }
    if (url.pathname.endsWith('/suggestions')) {
      state.reads++;
      const data = structuredClone(state.data);
      if (options.partial) {
        data.items = state.data.items.slice(
          url.searchParams.has('cursor') ? 1 : 0,
          url.searchParams.has('cursor') ? 2 : 1,
        );
        data.nextCursor = url.searchParams.has('cursor') ? null : data.resultVersion + '.1';
      }
      await json(route, envelope(data));
      return;
    }
    await route.fulfill({ status: 404, headers: cors });
  });
  return state;
}
async function openTerms(page: Page) {
  await page.getByRole('button', { name: 'Accept idea 1', exact: true }).click();
  await page.getByLabel('Funding goal', { exact: true }).fill('25.50');
  await page.getByLabel('Funding duration in seconds', { exact: true }).fill('600');
  await page.getByRole('button', { name: 'Review exact terms', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Confirm challenge terms', exact: true }),
  ).toBeVisible();
}
test('synthetic acceptance requires current optional disclosure and sends its exact reviewed version', async ({
  page,
}) => {
  const policy = {
    ...acceptancePolicyFixture(),
    extensionPolicy: {
      version: 'support-extension-v1',
      disclosure:
        'An authorized deadline extension committed before funding closes changes the cutoff for all contributions, including payments already started. Payment eligibility uses verified provider timing against the effective deadline.',
    },
  };
  const state = await scenario(page, { policy });
  await page.goto(fixture);
  await page.getByRole('button', { name: 'Accept idea 1', exact: true }).click();
  await page.getByLabel('Funding goal', { exact: true }).fill('25.50');
  await page.getByLabel('Funding duration in seconds', { exact: true }).fill('600');
  await expect(
    page.getByRole('button', { name: 'Review exact terms', exact: true }),
  ).toBeDisabled();
  await page
    .getByRole('checkbox', { name: /I understand and accept this funding extension policy/ })
    .check();
  await page.getByRole('button', { name: 'Review exact terms', exact: true }).click();
  await expect(page.getByText('Accepted extension disclosure', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm acceptance', exact: true }).click();
  await expect.poll(() => state.accepts.length).toBe(1);
  expect(state.accepts[0].body.extensionPolicyVersion).toBe('support-extension-v1');
});
test('acceptance defaults to a currency a ready payout account receives and flags the others', async ({
  page,
}) => {
  const state = await scenario(page, { paypalCurrencies: ['USD'] });
  await page.goto(fixture);
  await page.getByRole('button', { name: 'Accept idea 1', exact: true }).click();
  const dialog = page.getByRole('dialog');
  const currency = dialog.getByRole('combobox', { name: 'Currency' });
  await expect(currency).toHaveValue('USD');
  await expect(
    currency.locator('option', { hasText: 'EUR (no ready payout account)' }),
  ).toHaveCount(1);
  await page.getByLabel('Funding goal', { exact: true }).fill('100');
  await page.getByLabel('Funding duration in seconds', { exact: true }).fill('600');
  await currency.selectOption('EUR');
  await expect(dialog.getByRole('alert')).toContainText(
    'No ready Stripe or PayPal account can receive EUR. Choose USD, or finish payout setup.',
  );
  await expect(page.getByRole('link', { name: 'Open payout settings' })).toHaveAttribute(
    'href',
    '/account/payments',
  );
  await expect(
    page.getByRole('button', { name: 'Review exact terms', exact: true }),
  ).toBeDisabled();
  await currency.selectOption('USD');
  await page.getByRole('button', { name: 'Review exact terms', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('100.00 USD');
  expect(state.accepts).toHaveLength(0);
});
test('synthetic acceptance without configured policy remains unavailable', async ({ page }) => {
  const state = await scenario(page, { policy: null });
  await page.goto(fixture);
  await page.getByRole('button', { name: 'Accept idea 1', exact: true }).click();
  await expect(
    page.getByText('Challenge acceptance is not configured.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Review exact terms', exact: true }),
  ).toBeDisabled();
  expect(state.accepts).toHaveLength(0);
});
async function capture(page: Page, name: string) {
  if (!process.env.F04_CAPTURE_DIR) return;
  await page.locator('main').focus();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: `${process.env.F04_CAPTURE_DIR}/${name}-${test.info().project.name}.png`,
    fullPage: true,
  });
}
test('synthetic review preserves duplicate names, all credits, memberships and literal viewer text', async ({
  page,
}) => {
  const state = await scenario(page);
  state.data.items[0].text = '<img src=x onerror=alert(1)> ' + 'A'.repeat(200);
  await page.goto(fixture);
  await expect(
    page.getByRole('heading', { name: 'Review viewer ideas', exact: true }),
  ).toBeVisible();
  const idea = page.getByRole('article', { name: 'Idea 1', exact: true });
  await idea.getByText('All 2 author credits · 2 source submissions', { exact: true }).click();
  await expect(idea.getByText('Same viewer', { exact: true })).toHaveCount(2);
  await expect(idea.getByText('Account viewer-a', { exact: false })).toBeVisible();
  await expect(idea.locator('img')).toHaveCount(0);
  await expect(idea.getByRole('heading')).toContainText('<img src=x');
  await expect(
    idea.getByText('Original message links are not available for these sources.'),
  ).toBeVisible();
  await expect(idea.locator('a')).toHaveCount(0);
  expect(state.accepts).toHaveLength(0);
});
test('synthetic filters describe loaded pages and retain publication-bound pagination', async ({
  page,
}) => {
  await scenario(page, { partial: true });
  await page.goto(fixture + '&filter=recommended');
  await expect(page.getByText('1 of 2 safe ideas loaded.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Load more ideas', exact: true }).click();
  await expect(page.getByText('2 of 2 safe ideas loaded.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'All safe', exact: true }).click();
  await expect(page).not.toHaveURL(/filter=/);
  await expect(page.getByRole('article')).toHaveCount(2);
  if (test.info().project.name === 'desktop-chromium') {
    const all = await page.getByRole('button', { name: 'All safe', exact: true }).boundingBox();
    const recommended = await page
      .getByRole('button', { name: 'Recommended', exact: true })
      .boundingBox();
    expect(all?.y).toBe(recommended?.y);
  }
  await capture(page, 'review');
});
test('synthetic pin, dismiss and restore are explicit versioned metadata actions', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture);
  await page.getByRole('button', { name: 'Pin idea 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unpin idea 1', exact: true })).toBeEnabled();
  await expect(page.getByText('Idea 1 pinned to the top of this list.')).toBeVisible();
  const ideas = page.getByRole('region', { name: 'Viewer ideas' }).getByRole('article');
  await expect(ideas.first()).toHaveAttribute('aria-label', 'Idea 1');
  await page.getByRole('button', { name: 'Dismiss idea 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Accept idea 1', exact: true })).toBeDisabled();
  await expect(page.getByText('Idea 1 dismissed and moved to the bottom.')).toBeVisible();
  await expect(ideas.last()).toHaveAttribute('aria-label', 'Idea 1');
  await page.getByRole('button', { name: 'Restore idea 1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Accept idea 1', exact: true })).toBeEnabled();
  expect(state.patches).toEqual([
    { expectedVersion: 1, pinned: true, dismissed: false },
    { expectedVersion: 2, pinned: false, dismissed: true },
    { expectedVersion: 3, pinned: false, dismissed: false },
  ]);
  expect(state.accepts).toHaveLength(0);
});
test('synthetic acceptance reviews exact money and keeps other ideas after confirmed creation', async ({
  page,
}) => {
  const duplicateKeys: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && message.text().includes('same key'))
      duplicateKeys.push(message.text());
  });
  const state = await scenario(page);
  await page.goto(fixture);
  await openTerms(page);
  expect(state.accepts).toHaveLength(0);
  await expect(page.getByRole('dialog')).toContainText('25.50 EUR');
  await expect(page.getByRole('dialog')).toContainText('600 seconds');
  if (process.env.F04_CAPTURE_DIR)
    await page.screenshot({
      path: `${process.env.F04_CAPTURE_DIR}/accept-${test.info().project.name}.png`,
      fullPage: true,
    });
  await page.getByRole('button', { name: 'Confirm acceptance', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Accepted challenge', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Awaiting funding', { exact: true })).toBeVisible();
  expect(state.accepts[0].body).toEqual({
    expectedVersion: 1,
    analysisRunId: ids.run,
    resultVersion: ids.result,
    snapshotVersion: 3,
    goal: { amountMinor: '2550', currency: 'EUR' },
    fundingDurationSeconds: 600,
  });
  await expect(page.getByRole('article', { name: 'Idea 2', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Accept idea 2', exact: true })).toBeDisabled();
  expect(duplicateKeys).toEqual([]);
});
test('synthetic uncertain acceptance retries only the identical held body and key', async ({
  page,
}) => {
  let calls = 0;
  const state = await scenario(page, {
    accept: async (route) => {
      if (++calls === 1) await route.abort('failed');
      else await json(route, envelope(acceptedFixture()), 200);
    },
  });
  await page.goto(fixture);
  await openTerms(page);
  await page.getByRole('button', { name: 'Confirm acceptance', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Retry same acceptance', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to review', exact: true })).toBeDisabled();
  expect(state.accepts).toHaveLength(1);
  await page.getByRole('button', { name: 'Retry same acceptance', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Accepted challenge', exact: true }),
  ).toBeVisible();
  expect(state.accepts).toHaveLength(2);
  expect(state.accepts[1]).toEqual(state.accepts[0]);
});
test('synthetic acceptance conflict requires a refreshed deliberate review', async ({ page }) => {
  const state = await scenario(page, {
    accept: async (route) => {
      state.data.items[0].version = 2;
      await json(route, failure('STALE_VERSION'), 409);
    },
  });
  await page.goto(fixture);
  await openTerms(page);
  await page.getByRole('button', { name: 'Confirm acceptance', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('The result or idea changed.');
  await expect(page.getByRole('button', { name: 'Confirm acceptance', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Back to review', exact: true }).click();
  await openTerms(page);
  expect(state.accepts).toHaveLength(1);
});
test('synthetic empty, failed, restricted and processing results are distinct with no acceptance', async ({
  page,
}) => {
  const state = await scenario(page);
  for (const status of ['empty', 'failed', 'restricted', 'queued', 'running', 'pending'] as const) {
    state.data = {
      ...reviewFixture(),
      items: [],
      resultVersion: null,
      totalSafeCount: 0,
      recommendedCount: 0,
      analysis: {
        snapshotId: ids.snapshot,
        snapshotVersion: 3,
        analysisRunId: ['empty', 'pending'].includes(status) ? null : ids.run,
        state: status,
        resultVersion: null,
      },
    };
    await page.goto(fixture);
    await expect(
      page.getByRole('heading', { name: 'Collection results', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Accept idea 1', exact: true })).toHaveCount(0);
  }
  expect(state.accepts).toHaveLength(0);
});
test('synthetic restricted refresh and expired authority remove private suggestions', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(fixture);
  await expect(page.getByRole('article')).toHaveCount(2);
  state.data = {
    ...state.data,
    items: [],
    resultVersion: null,
    totalSafeCount: 0,
    recommendedCount: 0,
    analysis: { ...state.data.analysis!, state: 'restricted', resultVersion: null },
  };
  await page.getByRole('button', { name: 'Refresh results', exact: true }).click();
  await expect(page.getByText('These source ideas are restricted.', { exact: true })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  state.expired = true;
  await page.getByRole('button', { name: 'Refresh results', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Connect your stream to Darve', exact: true }),
  ).toBeVisible();
});
test('synthetic review and confirmation reflow at 320px and support keyboard and axe', async ({
  page,
}) => {
  await scenario(page);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(fixture);
  await openTerms(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Accept idea 1', exact: true })).toBeFocused();
});

test('synthetic changed publication cannot mix old and new cursor pages', async ({ page }) => {
  const state = await scenario(page, { partial: true });
  await page.goto(fixture);
  await expect(page.getByRole('article')).toHaveCount(1);
  state.data.resultVersion = ids.source;
  state.data.analysis!.resultVersion = ids.source;
  state.data.items = state.data.items.map((item, index) => ({
    ...item,
    id: ids.source + '.g' + (index + 1),
  }));
  await page.getByRole('button', { name: 'Load more ideas', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.getByRole('button', { name: 'Refresh results', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(state.accepts).toHaveLength(0);
});
test('synthetic unconfigured commercial policy is a definite unavailable prerequisite', async ({
  page,
}) => {
  const state = await scenario(page, {
    accept: (route) => json(route, failure('POLICY_UNAVAILABLE'), 503),
  });
  await page.goto(fixture);
  await openTerms(page);
  await page.getByRole('button', { name: 'Confirm acceptance', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Challenge terms are not configured on the server.',
  );
  await expect(
    page.getByRole('button', { name: 'Retry same acceptance', exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Back to review', exact: true })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.accepts).toHaveLength(1);
});
test('C22 shows a pending auto summary, then a compact AI reason without changing the idea order', async ({
  page,
}) => {
  const state = await scenario(page);
  state.data.items[0].reasonDetails = {
    version: 1,
    revision: 1,
    reasonSource: 'fallback',
    pending: true,
    reason: 'From chat. Your call if it fits the stream.',
    interpretation: 'Draw a cat.',
  };
  await page.goto(fixture);
  const first = page.getByRole('article', { name: 'Idea 1', exact: true });
  await expect(first.getByText('Auto summary', { exact: true })).toBeVisible();
  await expect(first.locator('.review-summary.review-muted')).toContainText(
    'From chat. Your call if it fits the stream.',
  );
  await expect(first.getByText('Draw a cat.', { exact: true })).toBeVisible();
  await expect(first.getByRole('button', { name: 'Accept idea 1', exact: true })).toBeEnabled();
  const headings = await page.getByRole('article').getByRole('heading').allTextContents();
  state.data.items[0].reasonDetails = {
    version: 1,
    revision: 2,
    reasonSource: 'ai',
    pending: false,
    reason: 'The familiar subject makes the drawing challenge easy to follow.',
    interpretation: 'Sketch a cat on stream.',
  };
  await expect(first.getByText('Sketch a cat on stream.', { exact: true })).toBeVisible();
  await expect(first).toContainText(
    'The familiar subject makes the drawing challenge easy to follow.',
  );
  await expect(first.getByText('Auto summary', { exact: true })).toHaveCount(0);
  expect(await page.getByRole('article').getByRole('heading').allTextContents()).toEqual(headings);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('C22 keeps the muted fallback when enrichment finishes without an AI reason', async ({
  page,
}) => {
  const state = await scenario(page);
  state.data.items[0].reasonDetails = {
    version: 1,
    revision: 2,
    reasonSource: 'fallback',
    pending: false,
    reason: 'From chat. Your call if it fits the stream.',
    interpretation: 'Draw a cat.',
  };
  await page.goto(fixture);
  const first = page.getByRole('article', { name: 'Idea 1', exact: true });
  await expect(first.locator('.review-summary.review-muted')).toContainText('Auto summary');
  await expect(first.locator('.review-summary.review-muted')).toContainText(
    'From chat. Your call if it fits the stream.',
  );
  await expect(first.getByRole('button', { name: 'Accept idea 1', exact: true })).toBeEnabled();
});

test('D12 private review allows or skips ideas and opens the existing challenge terms flow', async ({
  page,
}) => {
  const uncertain: UncertainIdea[] = [3, 4].map((n) => ({
    id: ids.result + '.g' + n,
    version: 1,
    roundId: ids.round,
    resultVersion: ids.result,
    analysisRunId: ids.run,
    snapshotVersion: 3,
    text: 'Invented private idea ' + n,
    supporterCount: n,
    reasonCode: 'policy_review_required',
    reasonLabel: 'Might break platform rules — your call',
    state: 'pending',
    selectedChallengeId: null,
  }));
  const state = await scenario(page, { uncertain });
  await page.goto(fixture);
  const section = page.getByRole('region', { name: 'Needs your call — only you can see this' });
  await expect(section).toBeVisible();
  await section
    .getByRole('article')
    .first()
    .getByRole('button', { name: 'Allow', exact: true })
    .click();
  await expect(section.getByRole('button', { name: 'Use this challenge' })).toBeEnabled();
  await section
    .getByRole('article')
    .nth(1)
    .getByRole('button', { name: 'Skip', exact: true })
    .click();
  await expect(section.getByText('Skipped', { exact: true })).toBeVisible();
  expect(state.data.items.map((i) => i.id)).toEqual([ids.result + '.g1', ids.result + '.g2']);
  await section.getByRole('button', { name: 'Use this challenge' }).click();
  await expect(
    page.getByRole('heading', { name: 'Configure challenge', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Invented private idea 3', { exact: true }).last()).toBeVisible();
  await page.getByLabel('Funding goal', { exact: true }).fill('25.50');
  await page.getByLabel('Funding duration in seconds', { exact: true }).fill('600');
  await page.getByRole('button', { name: 'Review exact terms', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Confirm challenge terms', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Allowed by you · version 2', { exact: true })).toBeVisible();
  expect(state.accepts).toHaveLength(0);
});
