import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { syntheticTemplateSession } from '../../src/services/templates/fixture.test-helper';
const stamp = '2026-11-04T12:00:00.000Z',
  base = 'http://127.0.0.1:4175/tests/fixtures/creator.html?view=shop';
const cors = {
  'access-control-allow-origin': 'http://127.0.0.1:4175',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'X-CSRF-Token,Content-Type,Idempotency-Key',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
};
const envelope = (data: unknown) => ({ schemaVersion: 1, serverTime: stamp, data });
const template = (id: string, displayName: string, amount: string | null, owned = false) => ({
  id,
  displayName,
  assetVersion: 1,
  priceRevision: amount === null ? null : 1,
  amount,
  available: true,
  owned,
  ownershipState: owned ? 'owned' : 'not_owned',
  palette: null as null | Record<'id' | 'name' | 'accent' | 'soft' | 'mid' | 'deep', string>,
});

async function scenario(page: Page) {
  const state = {
    balance: '100',
    glassOwned: false,
    redeem: false,
    pendingReads: 0,
    palette: false,
    posts: [] as string[],
  };
  const json = (route: Route, value: unknown) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: cors,
      body: JSON.stringify(value),
    });
  await page.route('http://127.0.0.1:3310/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname;
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (request.method() !== 'GET') {
      state.posts.push(path);
      if (state.redeem) {
        // The purchase is recorded; ownership is confirmed on a later read.
        state.glassOwned = true;
        state.balance = '75';
        state.pendingReads = 1;
        await json(
          route,
          envelope({
            templateId: 'minimal_glass',
            state: 'synchronization_pending',
            charged: '25',
            transactionId: '11223344-1234-4234-8234-112233445566',
            redemptionId: '22334455-1234-4234-8234-112233445566',
          }),
        );
        return;
      }
      await route.fulfill({ status: 500, headers: cors });
      return;
    }
    if (path === '/api/session') {
      await json(route, syntheticTemplateSession);
      return;
    }
    const pending = path === '/api/templates' && state.pendingReads > 0;
    if (pending) state.pendingReads--;
    const settle = (value: ReturnType<typeof template>) =>
      pending && value.owned && value.id !== 'standalone'
        ? { ...value, ownershipState: 'synchronization_pending' }
        : value;
    const templates = [
      template('standalone', 'Standalone', '0', true),
      template('minimal_glass', 'Glass', '25', state.glassOwned),
      // The server reports a family price and family ownership on every colour.
      template('glass_twitch', 'Glass Twitch', '25', state.glassOwned),
      template('drift', 'Drift', null),
      ...(state.palette
        ? [
            {
              ...template('minimal_glass_p_sunset', 'Glass · Sunset', '25', state.glassOwned),
              palette: {
                id: 'sunset',
                name: 'Sunset',
                accent: '#ff7a1a',
                soft: '#ffd2a8',
                mid: '#3a1d0c',
                deep: '#140904',
              },
            },
          ]
        : []),
    ];
    if (path === '/api/coins/account') {
      await json(
        route,
        envelope({
          balance: state.balance,
          spendableBalance: state.balance,
          revision: 1,
          state: 'synchronized',
          redemptionAllowed: true,
        }),
      );
      return;
    }
    if (path === '/api/templates') {
      await json(route, envelope({ templates: templates.map(settle) }));
      return;
    }
    if (path === '/api/template-entitlements') {
      await json(route, envelope({ templates: templates.filter((item) => item.owned) }));
      return;
    }
    await route.fulfill({ status: 404, headers: cors });
  });
  return state;
}

test('the shop groups the real catalogue into looks with looping previews and a coin chip', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(base);
  const catalogue = page.getByRole('region', { name: 'Catalogue' });
  await expect(catalogue.getByRole('article')).toHaveCount(3);
  await expect(catalogue.getByRole('heading', { name: 'Glass' })).toBeVisible();
  await expect(catalogue.getByText('25 coins · 2 colours')).toBeVisible();
  await expect(catalogue.getByText('Price not set')).toBeVisible();
  const chip = page.getByRole('link', { name: '100 Coins' });
  await expect(chip).toHaveAttribute('href', '/coins');
  // One frame over the grid draws every card's preview, so the overlay app boots once.
  const frame = catalogue.locator('iframe');
  await expect(frame).toHaveCount(1);
  await expect(frame).toHaveAttribute('src', /\/template-preview\.html\?mode=grid$/);
  const drawn = page.frameLocator('.shop-grid__frame');
  await expect(drawn.locator('[data-preview-template]')).toHaveCount(3);
  await expect(drawn.locator('[data-preview-template="standalone"] .obs-card')).toBeVisible();
  await expect(drawn.locator('[data-preview-template="minimal_glass"]')).toHaveCount(1);
  await expect(catalogue).toHaveClass(/is-ready/);
  expect((await new AxeBuilder({ page }).exclude('iframe').analyze()).violations).toEqual([]);
  expect(state.posts).toEqual([]);
});

test('a product shows its colours and moments, and unlocking opens the coin review', async ({
  page,
}) => {
  const state = await scenario(page);
  await page.goto(base);
  await page.getByRole('button', { name: /Glass/ }).click();
  await expect(page).toHaveURL(/look=glass/);
  const colours = page.getByRole('group', { name: 'Colour' });
  await expect(colours.getByRole('button')).toHaveCount(2);
  await expect(page.getByText('One unlock includes all 2 colours.')).toBeVisible();
  await colours.getByRole('button', { name: 'Twitch' }).click();
  await page
    .getByRole('group', { name: 'Preview moment' })
    .getByRole('button', { name: 'Funded' })
    .click();
  // The hero frame is reused: the colour and moment switch by message, not by reload.
  const hero = page.locator('.shop-product iframe');
  await expect(hero).toHaveCount(1);
  await expect(page.locator('.shop-product .shop-preview')).toHaveClass(/is-ready/);
  await expect(
    page
      .frameLocator('.shop-product iframe')
      .locator('[data-preview-template="glass_twitch"][data-preview-scene="funded"]'),
  ).toBeAttached();
  await expect(hero).toHaveAttribute('src', /template=minimal_glass&scene=auto/);
  await page.getByRole('button', { name: 'Unlock · 25 coins' }).click();
  await expect(page.getByRole('heading', { name: 'Unlock this look?' })).toBeVisible();
  await expect(page.getByText('Glass Twitch')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: '← Shop' }).click();
  await expect(page.getByRole('region', { name: 'Catalogue' })).toBeVisible();
  expect(state.posts).toEqual([]);
});

test('short balances link to coins and owned looks link to OBS', async ({ page }) => {
  const state = await scenario(page);
  state.balance = '10';
  const glass = base + '&look=glass';
  await page.goto(glass);
  await expect(page.getByRole('button', { name: 'Unlock · 25 coins' })).toBeDisabled();
  await expect(page.getByText('Not enough coins.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Earn coins with missions' })).toHaveAttribute(
    'href',
    '/coins',
  );
  state.glassOwned = true;
  await page.goto(glass);
  await expect(page.getByRole('link', { name: 'Use on OBS' })).toHaveAttribute('href', '/obs');
  await page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'Twitch' }).click();
  await expect(page.getByText('All 2 colours are yours.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Use on OBS' })).toHaveAttribute('href', '/obs');
  await expect(page.getByText('Price not set')).toHaveCount(0);
  expect(state.posts).toEqual([]);
});

test('unlocking opens a dialog and the colours become usable without a reload', async ({
  page,
}) => {
  const state = await scenario(page);
  state.redeem = true;
  await page.goto(base + '&look=glass');
  await page.getByRole('button', { name: 'Unlock · 25 coins' }).click();
  const dialog = page.getByRole('dialog', { name: 'Unlock this look?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('checkbox').check();
  await dialog.getByRole('button', { name: 'Unlock · 25 coins' }).click();
  const done = page.getByRole('dialog', { name: 'Unlocked' });
  await expect(done).toBeVisible({ timeout: 10_000 });
  await expect(done.getByRole('link', { name: 'Use on OBS' })).toHaveAttribute('href', '/obs');
  await done.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(done).toHaveCount(0);
  await page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'Twitch' }).click();
  await expect(page.getByText('All 2 colours are yours.')).toBeVisible();
  await expect(page.getByRole('link', { name: '75 Coins' })).toBeVisible();
  expect(state.posts.length).toBe(1);
});

test('a staff colour is offered with the look and previews on its own design', async ({ page }) => {
  const state = await scenario(page);
  state.palette = true;
  await page.goto(base);
  await expect(page.getByText('25 coins · 3 colours')).toBeVisible();
  await page.getByRole('button', { name: /Glass/ }).click();
  const colours = page.getByRole('group', { name: 'Colour' });
  await expect(colours.getByRole('button')).toHaveCount(3);
  await colours.getByRole('button', { name: 'Sunset' }).click();
  await expect(page.locator('.shop-product__variant-name')).toHaveText('Sunset');
  const frame = page.frameLocator('.shop-product iframe');
  await expect(frame.locator('.obs-palette[data-palette]')).toHaveAttribute(
    'style',
    /--pal-accent: #ff7a1a/,
  );
  await expect(frame.locator('[data-preview-template="minimal_glass"]')).toBeAttached();
  await page.getByRole('button', { name: 'Unlock · 25 coins' }).click();
  await expect(page.getByText('Glass · Sunset')).toBeVisible();
});
