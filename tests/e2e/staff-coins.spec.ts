import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  ids,
  envelope,
  problem,
  session,
  configuration,
  account,
  item,
} from '../../src/services/staff-coins/fixture.test-helper';
const base = 'http://127.0.0.1:4175/tests/fixtures/staff-coins.html';
async function scenario(page: Page, owner = true) {
  const state = {
    configuration: configuration(),
    account: account(),
    item: item(),
    extra: [] as ReturnType<typeof item>[],
    writes: [] as { path: string; key: string | null; body: Record<string, unknown> }[],
    mode: 'ok' as 'ok' | 'stale' | 'lost',
    expired: false,
    autoSync: false,
    pendingReads: 0,
    reads: [] as string[],
    fees: [
      {
        id: ids.ticket,
        revision: 1,
        policy: {
          version: 'darve-default-v1',
          currencies: {
            USD: {
              minimumMinor: '100',
              maximumMinor: '1000000',
              darveFee: { type: 'percentage', basisPoints: 1000, rounding: 'floor' },
            },
          },
        },
        createdAt: '2026-11-24T00:00:00.000Z',
        reason: null as string | null,
      },
    ],
  };
  await page.route('http://127.0.0.1:3320/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname;
    const send = (body: unknown, status = 200) =>
      route.fulfill({
        status,
        headers: {
          'content-type': 'application/json',
          'Access-Control-Allow-Origin': 'http://127.0.0.1:4175',
          'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Allow-Headers': 'Content-Type,X-Staff-CSRF,Idempotency-Key',
          'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        },
        body: JSON.stringify(body),
      });
    if (request.method() === 'OPTIONS') return send({});
    if (path === '/admin/v1/session') return send(envelope(session(owner)));
    if (path === '/admin/v1/auth/email-code') return send(envelope({ state: 'none_pending' }));
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as Record<string, unknown>;
      state.writes.push({ path, key: request.headers()['idempotency-key'] ?? null, body });
      if (state.mode === 'stale') {
        state.mode = 'ok';
        state.configuration.revision++;
        state.configuration.configurations[0].revision = state.configuration.revision;
        return send(problem('STALE_VERSION'), 409);
      }
      if (path.endsWith('/configuration-revisions')) {
        state.configuration = {
          ...state.configuration,
          revision: 2,
          configurations: [
            {
              ...state.configuration.configurations[0],
              revision: 2,
              active: Boolean(body.active),
              rewards: body.rewards as (typeof state.configuration.configurations)[0]['rewards'],
            },
          ],
        };
        if (state.mode === 'lost') {
          state.mode = 'ok';
          return route.abort('failed');
        }
        return send({ schemaVersion: 1, data: { revision: 2, state: 'configured' } });
      }
      if (path.endsWith('/adjustments')) {
        state.account.state = 'synchronization_pending';
        state.account.revision = 2;
        return send({
          schemaVersion: 1,
          data: { revision: 2, state: 'synchronization_pending', transactionId: ids.ticket },
        });
      }
      if (path.endsWith('/coins/palettes')) {
        const paletteId = String(body.paletteId);
        const colours = body.colours as Record<'accent' | 'soft' | 'mid' | 'deep', string>;
        state.extra = [
          ...state.extra,
          {
            ...state.item,
            id: state.item.id + '_p_' + paletteId,
            palette: { id: paletteId, name: String(body.name), ...colours },
          },
        ];
        return send(envelope({ paletteId, templates: 1 }));
      }
      if (path.endsWith('/visibility')) {
        const hidden = Boolean(body.hidden);
        state.item = { ...state.item, hidden, available: !hidden };
        return send(envelope({ templateId: state.item.id, hidden }));
      }
      if (path.endsWith('/prices')) {
        state.item = { ...state.item, amount: String(body.amount), priceRevision: 2 };
        return send(
          envelope({ templateId: state.item.id, revision: 2, amount: state.item.amount }),
        );
      }
      if (path.endsWith('/fee-agreements')) {
        const revision = state.fees[0].revision + 1;
        state.fees.unshift({
          id: ids.creator,
          revision,
          policy: body.policy as (typeof state.fees)[0]['policy'],
          createdAt: '2026-11-24T01:00:00.000Z',
          reason: String(body.reason),
        });
        return send(
          envelope({
            ownerId: ids.creator,
            agreementId: ids.creator,
            revision,
            createdAt: '2026-11-24T01:00:00.000Z',
          }),
        );
      }
      return send(problem('FORBIDDEN'), 403);
    }
    state.reads.push(path);
    if (path === '/admin/v1/coins/accounts')
      return send(
        envelope({
          items: [
            {
              id: ids.creator,
              displayName: 'Ada Creator',
              lastActivityAt: '2026-11-05T00:00:00.000Z',
              balance: state.account.balance,
              state: state.account.state,
            },
          ],
          nextCursor: null,
        }),
      );
    if (path === '/admin/v1/payments/creators/' + ids.creator + '/fee-agreements')
      return send(envelope({ ownerId: ids.creator, items: state.fees }));
    if (path === '/admin/v1/coins/configuration') return send(state.configuration);
    if (path === '/admin/v1/coins/accounts/' + ids.creator) {
      if (
        state.account.state === 'synchronization_pending' &&
        ++state.pendingReads >= 2 &&
        state.autoSync
      )
        state.account.state = 'synchronized';
      return send(state.account);
    }
    if (path === '/admin/v1/coins/templates')
      return send(envelope({ templates: [state.item, ...state.extra] }));
    if (path.endsWith('/configuration-history'))
      return send(envelope({ items: state.configuration.configurations, nextCursor: null }));
    if (path.endsWith('/ledger')) {
      if (url.searchParams.has('cursor') && state.expired)
        return send(problem('INVALID_INPUT'), 400);
      return send(
        envelope({
          items: [
            {
              id: ids.ticket,
              revision: 1,
              delta: '9007199254740993',
              amount: '9007199254740993',
              reason: 'Initial adjustment',
              actorRole: 'OWNER_ADMIN',
              actorName: null,
              balance: state.account.balance,
              kind: 'adjustment',
              createdAt: '2026-11-05T00:00:00.000Z',
            },
          ],
          nextCursor: url.searchParams.has('cursor') ? null : 'opaque-synthetic-next',
        }),
      );
    }
    if (path.endsWith('/prices'))
      return send(
        envelope({
          items: [{ revision: 1, amount: '10', createdAt: '2026-11-05T00:00:00.000Z' }],
          nextCursor: null,
        }),
      );
    return send(problem('NOT_FOUND'), 404);
  });
  return state;
}
async function reviewConfiguration(page: Page) {
  await page.getByLabel('Reward configuration reason').fill('Reviewed synthetic future rewards');
  await page.getByRole('button', { name: 'Review reward configuration', exact: true }).click();
}
async function confirm(page: Page) {
  await page
    .getByRole('checkbox', { name: 'I reviewed this exact target, values, reason and revision.' })
    .check();
  await page.getByRole('button', { name: 'Confirm coin change', exact: true }).click();
}
test('owner reviews exact future rewards and requires separate unchecked confirmation', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(base);
  await expect(
    page.getByRole('heading', { name: 'Coin administration', exact: true }),
  ).toBeVisible();
  await page.getByLabel('10 qualifying suggestions reward').fill('11');
  await reviewConfiguration(page);
  await expect(
    page.getByRole('button', { name: 'Confirm coin change', exact: true }),
  ).toBeDisabled();
  expect(state.writes).toHaveLength(0);
  await expect(page.getByText(/10 qualifying suggestions: 11 coins/)).toBeVisible();
  await confirm(page);
  await expect(page.locator('.staff-coins-command').getByRole('status')).toContainText(
    'server recorded',
  );
  expect(state.writes).toHaveLength(1);
  expect(state.writes[0]?.body).toMatchObject({
    expectedRevision: 1,
    rewards: { 'suggestions.10': '11' },
  });
});
test('cancelled review sends no request and permits a new explicit review', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(base);
  await reviewConfiguration(page);
  await page.getByRole('button', { name: 'Cancel coin review' }).click();
  await expect(page.getByRole('heading', { name: 'Review coin change' })).toHaveCount(0);
  expect(state.writes).toHaveLength(0);
});
test('lost configuration acknowledgement keeps same key and body across explicit retry', async ({
  page,
}) => {
  const state = await scenario(page);
  state.mode = 'lost';
  await page.goto(base);
  await reviewConfiguration(page);
  await confirm(page);
  await expect(page.locator('.staff-coins-command').getByRole('alert')).toContainText(
    'Result unconfirmed',
  );
  await expect(page.getByRole('button', { name: 'Creator account', exact: true })).toBeDisabled();
  await page
    .getByRole('checkbox', { name: 'I reviewed this exact target, values, reason and revision.' })
    .check();
  await page.getByRole('button', { name: 'Retry same coin change' }).click();
  await expect(page.locator('.staff-coins-command').getByRole('status')).toContainText(
    'server recorded',
  );
  expect(state.writes).toHaveLength(2);
  expect(state.writes[0]).toEqual(state.writes[1]);
});
test('stale configuration rejects old review and requires fresh values and confirmation', async ({
  page,
}) => {
  const state = await scenario(page);
  state.mode = 'stale';
  await page.goto(base);
  await reviewConfiguration(page);
  await confirm(page);
  await expect(page.locator('.staff-coins-command').getByRole('status')).toContainText(
    'reviewed version',
  );
  await expect(page.getByRole('heading', { name: 'Review coin change' })).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
  await reviewConfiguration(page);
  await expect(
    page.getByRole('button', { name: 'Confirm coin change', exact: true }),
  ).toBeDisabled();
  await expect(page.getByText('Reviewed revision: 2')).toBeVisible();
});
test('account adjustment retains exact large balance and acknowledges pending synchronization', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(base + '?view=account&owner=' + ids.creator);
  await expect(
    page.getByText('9,007,199,254,740,993 coins', { exact: true }).first(),
  ).toBeVisible();
  await page.getByLabel('Adjustment direction').selectOption('debit');
  await page.getByLabel('Adjustment coins').fill('10');
  await page.getByLabel('Balance adjustment reason').fill('Reviewed synthetic correction');
  await page.getByRole('button', { name: 'Review balance adjustment', exact: true }).click();
  await confirm(page);
  await expect(page.locator('.staff-coins-command').getByRole('status')).toContainText(
    'The server recorded the adjustment',
  );
  expect(state.writes[0]?.body).toMatchObject({
    direction: 'debit',
    amount: '10',
    confirmation: { ownerId: ids.creator, balance: '9007199254740993' },
  });
  await expect(
    page.getByText('9,007,199,254,740,993 coins', { exact: true }).first(),
  ).toBeVisible();
});
test('expired account cursor hides old page and supports explicit first-page recovery', async ({
  page,
}) => {
  const state = await scenario(page);
  state.expired = true;
  await page.goto(base + '?view=account&owner=' + ids.creator);
  await page.getByRole('button', { name: 'Next history page' }).click();
  await expect(page.getByRole('alert')).toContainText('cursor may have expired');
  await expect(page.getByRole('heading', { name: 'Recorded history' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Reload first history page', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Recorded history' })).toBeVisible();
});
test('template price supports explicit zero and renders external text literally', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(base + '?view=prices&template=synthetic_template');
  await expect(page.getByLabel('Template to inspect')).toHaveValue('synthetic_template');
  await expect(
    page.getByRole('option', { name: '<script>Literal template</script> (synthetic_template)' }),
  ).toHaveText('<script>Literal template</script> (synthetic_template)');
  expect(await page.locator('script:not([src])').count()).toBe(0);
  await page.getByLabel('New template price in coins').fill('0');
  await page.getByLabel('Template price reason').fill('Reviewed synthetic free price');
  await page.getByRole('button', { name: 'Review template price', exact: true }).click();
  await confirm(page);
  expect(state.writes[0]?.body).toMatchObject({
    expectedRevision: 1,
    amount: '0',
    confirmation: { templateId: 'synthetic_template' },
  });
  await expect(page.getByText('Current price: 0 coins · Price revision: 2')).toBeVisible();
});
test('Support direct navigation cannot load owner coin records or commands', async ({ page }) => {
  const state = await scenario(page, false);
  await page.goto(base);
  await expect(page.getByRole('heading', { name: 'Coin tools unavailable' })).toBeVisible();
  expect(state.reads).toHaveLength(0);
  expect(state.writes).toHaveLength(0);
});
test('coin tools support keyboard, reduced motion, 320px reflow and sampled accessibility', async ({
  page,
}) => {
  await scenario(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto(base);
  await page.getByLabel('Reward configuration reason').fill('Keyboard review');
  await page.getByRole('button', { name: 'Review reward configuration', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Review coin change' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: 'artifacts.local/f09-06/owner-mobile-synthetic-' + test.info().project.name + '.png',
    fullPage: true,
  });
});
test('owner reads a creator fee agreement and offers a sponsorship version', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(base + '?view=fees&owner=' + ids.creator);
  await expect(page.getByText('Version 1 · Darve default')).toBeVisible();
  await expect(page.getByText('USD: 10% · contributions 1.00–10,000.00')).toBeVisible();
  await page.getByLabel('Darve fee type').selectOption('percentage_plus_flat');
  await page.getByLabel('Darve fee percent (0–99.99)').fill('5');
  await page.getByLabel('Fixed amount per payment').fill('0.50');
  await page.getByLabel('Fee offer reason').fill('Sponsorship offer');
  await page.getByRole('button', { name: 'Review fee offer', exact: true }).click();
  await confirm(page);
  expect(state.writes.at(-1)).toMatchObject({
    path: '/admin/v1/payments/creators/' + ids.creator + '/fee-agreements',
    body: {
      expectedRevision: 1,
      confirmation: { ownerId: ids.creator },
      policy: {
        currencies: {
          USD: {
            minimumMinor: '100',
            maximumMinor: '1000000',
            darveFee: { type: 'percentage_plus_flat', basisPoints: 500, amountMinor: '50' },
          },
        },
      },
    },
  });
  await expect(page.getByText('Version 2 · Staff offer: Sponsorship offer')).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('automatically re-reads an adjusted account and stops when canonical state synchronizes', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(base + '?view=account&owner=' + ids.creator);
  await page.getByLabel('Adjustment coins').fill('10');
  await page.getByLabel('Balance adjustment reason').fill('Reviewed correction');
  await page.getByRole('button', { name: 'Review balance adjustment', exact: true }).click();
  await confirm(page);
  await expect(page.getByText('synchronization pending', { exact: true })).toBeVisible();
  const pendingReads = state.pendingReads;
  state.autoSync = true;
  await expect(page.getByText('synchronized', { exact: true })).toBeVisible();
  const count = state.reads.length;
  await page.clock.install();
  await page.clock.runFor(30000);
  expect(state.reads).toHaveLength(count);
  expect(state.pendingReads).toBeGreaterThan(pendingReads);
});

test('finds a creator by prefix and loads the selected coin account', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(base);
  await page.getByRole('button', { name: 'Creator account', exact: true }).click();
  await page.getByLabel('Creator name or login').fill('Ada');
  await expect(page.getByRole('table', { name: 'Creator accounts' })).toBeVisible();
  await page.getByRole('button', { name: /^Ada Creator/ }).click();
  await expect(page).toHaveURL(new RegExp('view=account&owner=' + ids.creator));
  await expect(page.getByLabel('Creator account ID (required)', { exact: true })).toHaveValue(
    ids.creator,
  );
  expect(state.reads).toContain('/admin/v1/coins/accounts');
});
test('template prices are set once per look and colours point to it', async ({ page }) => {
  const state = await scenario(page);
  state.extra = ['comet', 'comet_kick', 'comet_twitch'].map((id) => ({
    ...item(),
    id,
    displayName: 'Comet ' + id,
  }));
  await page.goto(base + '?view=prices&template=comet');
  await expect(
    page.getByRole('option', { name: 'Comet comet (comet) · price covers 2 colours' }),
  ).toHaveCount(1);
  await expect(page.getByRole('option', { name: /comet_kick/ })).toHaveCount(0);
  await expect(page.getByText('This price also applies to its 2 colour versions.')).toBeVisible();
  await page.goto(base + '?view=prices&template=comet_kick');
  await expect(page.getByRole('status')).toContainText(
    'comet_kick is a Comet colour. Its price follows',
  );
  await expect(page.getByLabel('New template price in coins')).toHaveCount(0);
  await page.getByRole('button', { name: 'comet', exact: true }).click();
  await expect(page.getByLabel('Template to inspect')).toHaveValue('comet');
  await expect(page.getByLabel('New template price in coins')).toBeVisible();
});

test('staff hide a look for everyone and show it again', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(base + '?view=prices&template=synthetic_template');
  await expect(page.getByText('Available', { exact: false }).first()).toBeVisible();
  await page.getByLabel('Hide look reason').fill('Pulled for design review');
  await page.getByRole('button', { name: 'Review hide look', exact: true }).click();
  await confirm(page);
  expect(state.writes.at(-1)?.body).toMatchObject({
    expectedHidden: false,
    hidden: true,
    confirmation: { templateId: 'synthetic_template' },
  });
  await expect(page.getByText(/Hidden for everyone/)).toBeVisible();
  await expect(page.getByRole('option', { name: /· hidden/ })).toHaveCount(1);
  // Prices stay editable while a look is hidden.
  await expect(page.getByLabel('New template price in coins')).toBeEnabled();
  await page.getByLabel('Show look reason').fill('Review finished');
  await page.getByRole('button', { name: 'Review show look', exact: true }).click();
  await confirm(page);
  expect(state.writes.at(-1)?.body).toMatchObject({ expectedHidden: true, hidden: false });
  await expect(page.getByRole('option', { name: /· hidden/ })).toHaveCount(0);
});

test('staff add a colour that every look gets', async ({ page }) => {
  const state = await scenario(page);
  await page.goto(base + '?view=prices&template=synthetic_template');
  await expect(page.getByText('No staff colours yet.')).toBeVisible();
  await page.getByLabel('Colour id').fill('sunset');
  await page.getByLabel('Colour name').fill('Sunset');
  await page.getByLabel('Staff colour reason').fill('Seasonal colour');
  await page.getByRole('button', { name: 'Review staff colour', exact: true }).click();
  await confirm(page);
  expect(state.writes.at(-1)).toMatchObject({
    path: '/admin/v1/coins/palettes',
    body: {
      paletteId: 'sunset',
      name: 'Sunset',
      colours: { accent: '#ff7a1a', soft: '#ffd2a8', mid: '#3a1d0c', deep: '#140904' },
      confirmation: { paletteId: 'sunset' },
    },
  });
  await expect(page.getByRole('listitem').filter({ hasText: 'Sunset (sunset)' })).toBeVisible();
  // A palette colour is not a separate template to price.
  await expect(page.getByRole('option', { name: /_p_sunset/ })).toHaveCount(0);
  await page.getByLabel('Colour id').fill('sunset');
  await expect(page.getByText('This colour id already exists.')).toBeVisible();
});
