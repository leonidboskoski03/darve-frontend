import type { Page } from '@playwright/test';

/** Signs out through the workspace account menu. */
export async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

/**
 * Workspace notifications (new coins, finished missions, support replies) read the coin
 * account and the support event stream on every signed-in page. Specs about other screens
 * answer both as unavailable, which switches those notifications off for the test.
 */
export async function muteWorkspaceAlerts(page: Page, { coins = true } = {}) {
  await page.route('**/api/support/tickets/events', (route) =>
    route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
  );
  if (coins)
    await page.route('**/api/coins/account', (route) =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{}' }),
    );
}
