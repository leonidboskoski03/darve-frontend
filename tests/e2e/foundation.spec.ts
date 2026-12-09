import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('standalone landing is keyboard reachable, responsive and exposes the real connection entry', async ({
  page,
}) => {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('PAID');
  await expect(page.getByText('Frontend foundation', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  const connect = page.getByRole('button', { name: 'Connect', exact: true });
  await connect.focus();
  await page.keyboard.press('Enter');
  for (const provider of ['Twitch', 'YouTube', 'Kick']) {
    const link = page.getByRole('link', { name: `Connect with ${provider}` });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/authorize?provider=' + provider.toLowerCase());
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Connect with Twitch' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(connect).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(failures).toEqual([]);
  // Let focus/hover colour transitions settle so axe measures final colours, not a mid-fade frame.
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished.catch(() => undefined)),
    ),
  );
  const accessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    accessibility.violations.flatMap(({ id, nodes }) =>
      nodes.map(({ target, failureSummary }) => ({ id, target, failureSummary })),
    ),
  ).toEqual([]);
  await connect.click();
  await page.getByRole('link', { name: 'Connect with Twitch' }).click();
  await expect(page).toHaveURL(/\/authorize/);
});

test('unknown deep links render a real not-found page and navigate back', async ({ page }) => {
  await page.goto('/missing-route');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await page.getByRole('link', { name: 'Return to Darve' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('PAID');
  await expect(page).toHaveTitle('Darve - The Engagement Engine');
  await expect(page.getByRole('main')).toBeFocused();
});

test('reduced motion keeps all content visible without moving the heading', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeVisible();
  await expect(heading.locator('..')).toHaveCSS('transform', 'none');
  await expect(page.locator('html')).not.toHaveClass(/\blenis\b/);
  await expect(page.locator('video')).toHaveJSProperty('paused', true);
  await page
    .getByRole('button', { name: /Select challenge: STREAM IN A DINOSAUR COSTUME/ })
    .click();
  if (page.viewportSize()!.width <= 720) {
    await expect(page.locator('.dv64-overlay-mock')).toBeVisible();
    await expect(page.locator('.dv64-overlay-mock')).toContainText('€150');
    await expect(page.locator('.dv64-overlay-inline .obs-card')).toHaveCount(0);
  } else {
    const demo = page.locator('.dv64-overlay-inline .obs-card');
    await expect(demo).toBeVisible();
    await expect(demo).toContainText('STREAM IN A DINOSAUR COSTUME');
    await expect(demo).toContainText('150.00 EUR');
    await expect(demo).toHaveCSS('animation-name', 'none');
    await expect(page.locator('.dv64-demo-stage iframe')).toHaveCount(0);
  }
});

test('reduced motion shows the finished How It Works scenes; FAQ drawers and the carousel respond', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const funding = page.getByRole('img', { name: /challenge is funded/ });
  await funding.scrollIntoViewIfNeeded();
  await expect(funding.locator('[data-hiw="raised"]')).toHaveText('50.00');
  await expect(funding.getByText('Funded', { exact: true })).toBeVisible();

  const question = page.getByRole('button', { name: 'What is Darve?' });
  const answer = page.getByRole('region', { name: 'What is Darve?' });
  await expect(answer).toBeHidden();
  await question.click();
  await expect(question).toHaveAttribute('aria-expanded', 'true');
  await expect(answer).toBeVisible();
  await expect(answer).toContainText('interactive platform');
  await question.click();
  await expect(answer).toBeHidden();

  // Phones leave out the creator reactions section.
  if (page.viewportSize()!.width <= 720) return;
  const slides = page.getByRole('group', { name: /of 6:/ });
  await expect(slides.first()).toHaveAttribute('aria-current', 'true');
  await page.getByRole('button', { name: 'Next creator reaction' }).click();
  await expect(slides.nth(1)).toHaveAttribute('aria-current', 'true');
  await slides.nth(3).click();
  await expect(slides.nth(3)).toHaveAttribute('aria-current', 'true');
});

test('landing legal links open the published Terms, Privacy and Safety pages', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const [label, path] of [
    ['Terms and Conditions', '/legal/terms'],
    ['Privacy Policy', '/privacy'],
    ['Safety Guidelines', '/safety'],
  ]) {
    await page.goto('/');
    await page.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByText('EFFECTIVE MARCH 24, 2026', { exact: true })).toBeVisible();
    await expect(page.getByText(/not yet in force/i)).toHaveCount(0);
  }
});
