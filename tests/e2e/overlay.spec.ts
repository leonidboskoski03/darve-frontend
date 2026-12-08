import { randomUUID } from 'node:crypto';
import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import jsQR from 'jsqr';
import { catalogueTemplate } from '../../src/entities/overlay-template/index';
import {
  acceptedFrame,
  displayId,
  grantId,
} from '../../src/services/realtime/fixtures.test-support';
import { OverlaySnapshotV2ResponseSchema } from '../../src/services/contracts/index';
import { syntheticReportingSession } from '../../src/services/reporting/fixture.test-helper';
const origin = 'http://127.0.0.1:4175',
  base = origin + '/tests/fixtures/overlay.html?displayId=' + displayId;
type Frame = ReturnType<typeof OverlaySnapshotV2ResponseSchema.parse>;
declare global {
  interface Window {
    syntheticOverlay: { emit(frame: Frame): void; calls: string[]; bootstrap: number };
  }
}
async function display(page: Page, compact = false) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.clock.install();
  const frame = OverlaySnapshotV2ResponseSchema.parse(acceptedFrame(2));
  frame.data.viewerUrl = 'https://example.test/s/synthetic-creator';
  if (compact) {
    const asset = catalogueTemplate('darve_compact', 4)!;
    frame.data.preferences.template = {
      revision: 2,
      templateId: asset.id,
      assetVersion: asset.version,
      available: true,
      renderer: { key: asset.key, hash: asset.hash },
    };
  }
  await page.addInitScript(
    ({ frame, displayId, grantId }) => {
      const original = window.fetch.bind(window),
        sources = new Set<ReadableStreamDefaultController<Uint8Array>>();
      let current = frame;
      const event = (data: typeof frame, type = 'overlay.snapshot') =>
        `id: ${displayId}.v${data.data.version}\nevent: ${type}\ndata: ${JSON.stringify({ schemaVersion: 2, eventId: `${displayId}.v${data.data.version}`, occurredAt: data.serverTime, resourceType: 'overlay', resourceId: displayId, resourceVersion: data.data.version, type, data: data.data })}\n\n`;
      const control = {
        calls: [] as string[],
        bootstrap: 0,
        emit(data: typeof frame) {
          current = data;
          for (const source of sources) source.enqueue(new TextEncoder().encode(event(data)));
        },
      };
      window.syntheticOverlay = control;
      window.fetch = (input, init) => {
        const url = new URL(
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        );
        if (url.origin !== 'http://127.0.0.1:3310') return original(input, init);
        control.calls.push(url.pathname);
        if (url.pathname.endsWith('/session')) {
          control.bootstrap++;
          return Promise.resolve(
            new Response(
              JSON.stringify({
                schemaVersion: 1,
                serverTime: frame.serverTime,
                data: { displayId, grantId },
              }),
              { headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        if (url.pathname.endsWith('/snapshot'))
          return Promise.resolve(
            new Response(JSON.stringify(current), {
              headers: { 'content-type': 'application/json' },
            }),
          );
        if (!url.pathname.endsWith('/events'))
          return Promise.reject(new Error('Unexpected synthetic request'));
        let source: ReadableStreamDefaultController<Uint8Array>;
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            source = controller;
            sources.add(controller);
            controller.enqueue(
              new TextEncoder().encode(
                event(
                  {
                    ...current,
                    serverTime: new Date(Date.parse(current.serverTime) - 1000).toISOString(),
                  },
                  'resync_required',
                ),
              ),
            );
          },
          cancel() {
            sources.delete(source);
          },
        });
        init?.signal?.addEventListener(
          'abort',
          () => {
            if (sources.delete(source)) source.close();
          },
          { once: true },
        );
        return Promise.resolve(
          new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
        );
      };
    },
    { frame, displayId, grantId },
  );
  await page.goto(base + '#grant=' + 's'.repeat(43));
  await expect(page.getByRole('heading', { name: 'Synthetic challenge' })).toBeVisible();
  return frame;
}
test('OBS reflects early close and the server review state without retaining a countdown', async ({
  page,
}) => {
  const frame = await display(page);
  const clock = Date.parse(frame.serverTime);
  frame.data = {
    ...frame.data,
    version: frame.data.version + 1,
    presentationState: 'collecting',
    reviewState: 'collecting',
    collectionClosesAt: new Date(clock + 30_000).toISOString(),
    challengeId: null,
    challenge: null,
    qrPayload: null,
  };
  frame.serverTime = new Date(clock + 1_000).toISOString();
  await page.evaluate((value) => window.syntheticOverlay.emit(value), frame);
  await expect(page.getByLabel('Collection time remaining')).toHaveText(/^0:(28|29)$/);

  const transitions = [
    ['collection_closed', 'closing', 'Ideas closed'],
    ['analysis_running', 'delayed', 'Analysis is delayed'],
    ['analysis_failed', 'analysis_failed', 'Analysis could not finish'],
    ['choosing', 'ready', 'Ideas are ready for review'],
    ['choosing', 'fallback', 'Showing previously reviewed ideas in fallback order'],
  ] as const;
  for (const [presentationState, reviewState, message] of transitions) {
    frame.data = {
      ...frame.data,
      version: frame.data.version + 1,
      presentationState,
      reviewState,
      collectionClosesAt: null,
    };
    frame.serverTime = new Date(Date.parse(frame.serverTime) + 1_000).toISOString();
    await page.evaluate((value) => window.syntheticOverlay.emit(value), frame);
    await expect(page.getByRole('heading', { name: message })).toBeVisible();
    await expect(page.getByLabel('Collection time remaining')).toHaveCount(0);
  }
});
test('compact approved renderer preserves transparency and QR pixels at broadcast sizes', async ({
  page,
}) => {
  const frame = await display(page, true);
  await expect(page.locator('.obs-stage')).toHaveAttribute('data-template', 'compact');
  // Owner change 2026-11-23: Compact shares the standard 960px card size.
  await expect(page.locator('.obs-card')).toHaveCSS('width', '960px');
  for (const size of [150, 100]) {
    const pixels = await page
      .getByRole('img', { name: 'Scan to fund this challenge' })
      .evaluate(async (node, size) => {
        const image = new Image();
        image.src =
          'data:image/svg+xml;charset=utf-8,' +
          encodeURIComponent(new XMLSerializer().serializeToString(node));
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, 0, size, size);
        return Array.from(ctx.getImageData(0, 0, size, size).data);
      }, size);
    expect(jsQR(new Uint8ClampedArray(pixels), size, size)?.data).toBe(frame.data.qrPayload);
  }
  if (test.info().project.name === 'desktop-chromium') {
    await page.locator('.obs-card').screenshot({
      path: 'artifacts.local/f09-05/compact-synthetic-1080.png',
      omitBackground: true,
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    frame.data.version++;
    frame.data.preferences.styles.scale = 2 / 3;
    await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
    await page.locator('.obs-card').screenshot({
      path: 'artifacts.local/f09-05/compact-synthetic-720.png',
      omitBackground: true,
    });
  }
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)',
  );
});
test('compact descriptor changes hide unsupported updates, wrong hashes and withdrawals immediately', async ({
  page,
}) => {
  const frame = await display(page, true),
    good = structuredClone(frame.data.preferences.template);
  for (const change of [
    { assetVersion: 1 },
    { assetVersion: 5 },
    { renderer: { key: 'darve_compact', hash: 'a'.repeat(64) } },
    { available: false },
  ]) {
    frame.data.version++;
    frame.data.preferences.template = { ...good, ...change };
    await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
    await expect(page.locator('.obs-card')).toHaveCount(0);
    frame.data.version++;
    frame.data.preferences.template = good;
    await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
    await expect(page.locator('.obs-card')).toBeVisible();
  }
});
test('synthetic OBS bootstrap sanitizes before reads, isolates assets and preserves exact money', async ({
  page,
}) => {
  await display(page);
  expect(page.url()).toBe(`${origin}/overlay/${displayId}#grantId=${grantId}`);
  await expect(page.getByText('90071992547409.92 EUR', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.syntheticOverlay.bootstrap)).toBe(1);
  expect(
    await page.evaluate(() =>
      window.syntheticOverlay.calls.every((path) => path.startsWith('/api/overlays/')),
    ),
  ).toBe(true);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  if (test.info().project.name === 'desktop-chromium')
    await page
      .locator('.obs-card')
      .screenshot({ path: 'artifacts.local/f07/overlay-synthetic.png', omitBackground: true });
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)',
  );
});
test('synthetic rendered QR pixels independently decode to the exact selected public URL at two stream scales', async ({
  page,
}) => {
  const frame = await display(page);
  const svg = page.getByRole('img', { name: 'Scan to fund this challenge' });
  await expect(page.getByText('example.test/s/synthetic-creator', { exact: true })).toBeVisible();
  for (const size of [150, 100]) {
    const pixels = await svg.evaluate(async (node, size) => {
      const image = new Image();
      image.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent(new XMLSerializer().serializeToString(node));
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(image, 0, 0, size, size);
      return Array.from(ctx.getImageData(0, 0, size, size).data);
    }, size);
    expect(jsQR(new Uint8ClampedArray(pixels), size, size)?.data).toBe(frame.data.qrPayload);
  }
});
test('synthetic OBS stale content hides immediately and only a new validated frame restores it', async ({
  page,
}) => {
  const frame = await display(page);
  await page.clock.runFor(16000);
  await expect(page.locator('.obs-card')).toHaveCount(0);
  frame.serverTime = new Date(Date.parse(frame.serverTime) + 17000).toISOString();
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.getByRole('heading', { name: 'Synthetic challenge' })).toBeVisible();
});
test('synthetic OBS visibility and activation events clear presentation and reacquire fresh cookie-only state', async ({
  page,
}) => {
  await display(page);
  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent('obsSourceVisibleChanged', { detail: { visible: false } }),
    ),
  );
  await expect(page.locator('.obs-card')).toHaveCount(0);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('obsSourceActiveChanged', { detail: { active: false } })),
  );
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('obsSourceVisibleChanged', { detail: { visible: true } })),
  );
  await expect(page.locator('.obs-card')).toHaveCount(0);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('obsSourceActiveChanged', { detail: { active: true } })),
  );
  await expect(page.locator('.obs-card')).toBeVisible();
  expect(await page.evaluate(() => window.syntheticOverlay.bootstrap)).toBe(1);
});
test('synthetic selected source removal and unsupported templates do not retain content or QR', async ({
  page,
}) => {
  const frame = await display(page);
  frame.data.version++;
  frame.data.preferences.template.available = false;
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.locator('.obs-card')).toHaveCount(0);
  frame.data.version++;
  frame.data.preferences.template.available = true;
  frame.data.presentationState = 'accepted_unavailable';
  frame.data.challenge!.contentAvailability = 'unavailable';
  frame.data.challenge!.terms.text = null;
  frame.data.qrPayload = null;
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.locator('.obs-card')).toHaveCount(0);
});
test('synthetic OBS updates partial funding and suppresses the QR only when the goal is reached', async ({
  page,
}) => {
  const frame = await display(page);
  const challenge = frame.data.challenge!;
  challenge.terms.goal = { amountMinor: '2000', currency: 'USD' };
  challenge.funding = {
    ...challenge.funding,
    revision: challenge.funding.revision + 1,
    confirmedGross: '500',
    eligibleGross: '500',
    unclassifiedGross: '0',
  };
  challenge.donors = { latest: 'mia.plays', top: 'Leo_77' };
  frame.data.version++;
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  const meta = page.locator('.obs-meta-line');
  await expect(meta).toContainText('Latest');
  await expect(meta).toContainText('mia.plays');
  await expect(meta).toContainText('Top');
  await expect(meta).toContainText('Leo_77');
  await expect(page.locator('.obs-funding strong')).toContainText('5.00');
  await expect(page.getByRole('img')).toBeVisible();

  frame.data.version++;
  frame.data.presentationState = 'accepted_closed';
  frame.data.qrPayload = null;
  frame.data.challenge!.funding.state = 'funded';
  frame.data.challenge!.performance.state = 'awaiting_performance';
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.getByText('Goal reached', { exact: true })).toBeVisible();
  await expect(page.getByText('Challenge completed')).toHaveCount(0);
  await expect(page.getByText('Leo_77', { exact: true })).toBeVisible();
  await expect(page.getByRole('img')).toHaveCount(0);
  frame.data.version++;
  frame.data.challenge!.performance = {
    ...frame.data.challenge!.performance,
    revision: 2,
    state: 'declared_complete',
    declarationId: grantId,
    declaredAt: frame.serverTime,
    streamContextStatus: 'confirmed_original_broadcast',
  };
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.getByText('Challenge completed', { exact: true })).toBeVisible();
  await expect(page.getByText('Streamer finished', { exact: true })).toBeVisible();
  await expect(page.getByRole('img')).toHaveCount(0);
});
test('synthetic closed contribution window retains challenge without QR and never declares performance', async ({
  page,
}) => {
  const frame = await display(page);
  frame.data.version++;
  frame.data.presentationState = 'accepted_closed';
  frame.data.qrPayload = null;
  await page.evaluate((frame) => window.syntheticOverlay.emit(frame), frame);
  await expect(page.getByRole('heading', { name: 'Synthetic challenge' })).toBeVisible();
  await expect(page.getByRole('img')).toHaveCount(0);
  await expect(page.getByText('Contribution window closed', { exact: true })).toBeVisible();
  await expect(page.getByText('Challenge completed')).toHaveCount(0);
});
const envelope = (data: unknown) => ({
  schemaVersion: 1,
  serverTime: new Date().toISOString(),
  data,
});
const cors = {
  'access-control-allow-origin': origin,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'X-CSRF-Token,Content-Type',
  'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
};
async function owner(page: Page, withDisplay = true) {
  // The fixture rewrites its URL to the real route. Serve the same fixture on a true reload.
  await page.route(
    (url) => url.origin === origin && url.pathname === '/obs',
    async (route) => {
      const response = await route.fetch({ url: origin + '/tests/fixtures/creator.html?view=obs' });
      await route.fulfill({ response });
    },
  );
  await page.addInitScript(() => {
    if (location.pathname !== '/obs') return;
    const params = new URLSearchParams(location.search);
    params.set('view', 'obs');
    history.replaceState(history.state, '', '/obs?' + params.toString());
  });
  const frame = OverlaySnapshotV2ResponseSchema.parse(acceptedFrame(2));
  const compact = catalogueTemplate('darve_compact', 4)!;
  const twitch = catalogueTemplate('compact_twitch', 4)!;
  const glass = catalogueTemplate('minimal_glass', 4)!;
  const describe = (asset: typeof compact, revision: number) => ({
    revision,
    templateId: asset.id,
    assetVersion: asset.version,
    available: true,
    renderer: { key: asset.key, hash: asset.hash },
  });
  const state = {
    issued: 0,
    hasDisplay: withDisplay,
    issueFailure: null as 500 | 503 | 'network' | 'malformed-503' | null,
    saved: [] as unknown[],
    revoked: [] as string[],
    issuedIds: [] as string[],
    revokeUnavailable: false,
    revokeGate: null as Promise<void> | null,
    selectionReadGate: null as Promise<void> | null,
    selection: {
      displayId,
      version: 1,
      roundId: null as string | null,
      challengeId: null as string | null,
    },
    preferences: {
      ...frame.data.preferences,
      streamDelaySeconds: 10,
      template: describe(compact, 1),
    },
    templateChanges: 0,
  };
  const reply = (route: Route, data: unknown, status = 200) =>
    route.fulfill({
      status,
      headers: cors,
      contentType: 'application/json',
      body: JSON.stringify(data),
    });
  await page.route('http://127.0.0.1:3310/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      method = request.method();
    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (url.pathname === '/api/session') {
      await reply(route, syntheticReportingSession);
      return;
    }
    if (url.pathname === '/api/coins/account') {
      await reply(
        route,
        envelope({
          revision: 1,
          balance: '0',
          spendableBalance: '0',
          state: 'synchronized',
          redemptionAllowed: true,
        }),
      );
      return;
    }
    if (['/api/templates', '/api/template-entitlements'].includes(url.pathname)) {
      await reply(
        route,
        envelope({
          templates: (url.pathname === '/api/templates'
            ? [compact, twitch, glass]
            : [compact, twitch]
          ).map((asset) => ({
            id: asset.id,
            displayName: asset.name,
            assetVersion: asset.version,
            available: true,
            amount: asset === glass ? '100' : '0',
            priceRevision: 1,
            owned: asset !== glass,
            ownershipState: asset === glass ? 'not_owned' : 'owned',
            palette: null,
          })),
        }),
      );
      return;
    }
    if (url.pathname === '/api/template-preferences') {
      if (method === 'GET' && state.selectionReadGate) await state.selectionReadGate;
      if (method === 'POST') {
        expect(request.postDataJSON()).toMatchObject({
          expectedRevision: 1,
          templateId: twitch.id,
        });
        state.templateChanges++;
        state.preferences = {
          ...state.preferences,
          version: state.preferences.version + 1,
          template: describe(twitch, 2),
        };
      }
      await reply(route, envelope(state.preferences.template));
      return;
    }
    if (url.pathname === '/api/overlay-preferences') {
      if (method === 'PATCH') {
        const body = request.postDataJSON() as {
          styles: typeof state.preferences.styles;
          streamDelaySeconds?: number;
        };
        state.saved.push(request.postDataJSON());
        state.preferences = {
          ...state.preferences,
          version: state.preferences.version + 1,
          styles: body.styles,
          streamDelaySeconds: body.streamDelaySeconds ?? state.preferences.streamDelaySeconds ?? 0,
        };
      }
      await reply(route, {
        schemaVersion: 2,
        serverTime: frame.serverTime,
        data: state.preferences,
      });
      return;
    }
    if (url.pathname === '/api/overlay-grants') {
      state.issued++;
      if (state.issueFailure === 'network') {
        await route.abort('failed');
        return;
      }
      if (state.issueFailure === 'malformed-503') {
        await reply(route, {}, 503);
        return;
      }
      if (state.issueFailure) {
        await reply(
          route,
          {
            schemaVersion: 1,
            serverTime: frame.serverTime,
            error: {
              code: 'SERVICE_UNAVAILABLE',
              message: 'private',
              requestId: 'test',
              retryable: true,
              retryAfterSeconds: 1,
              issues: [],
              refetch: null,
            },
          },
          state.issueFailure,
        );
        return;
      }
      state.hasDisplay = true;
      const id = randomUUID();
      state.issuedIds.push(id);
      await reply(
        route,
        envelope({
          id,
          displayId,
          expiresAt: null,
          selection: state.selection,
          presentationUrl: `${origin}/overlay/${displayId}#grant=${(state.issuedIds.length === 1 ? 's' : 't').repeat(43)}`,
        }),
        201,
      );
      return;
    }
    if (url.pathname.startsWith('/api/overlay-grants/')) {
      await state.revokeGate;
      if (state.revokeUnavailable) return route.abort('failed');
      state.revoked.push(url.pathname.split('/').at(-1)!);
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (url.pathname === '/api/overlay-displays/current') {
      await reply(
        route,
        envelope(
          state.hasDisplay
            ? { ...state.selection, viewerUrl: 'https://example.test/s/synthetic-creator' }
            : null,
        ),
      );
      return;
    }
    await reply(route, envelope({}), 404);
  });
  await page.goto(
    origin +
      '/tests/fixtures/creator.html?view=obs' +
      (withDisplay ? '&displayId=' + displayId : ''),
  );
  await expect(page.getByRole('heading', { name: 'Design & position', exact: true })).toBeVisible();
  return state;
}

test('colour changes keep placement mounted and preserve an unsaved layout', async ({ page }) => {
  const state = await owner(page);
  const layout = page.getByRole('group', { name: 'Stream preview 1920 by 1080' });
  const colour = page.getByRole('button', { name: 'Twitch', exact: true });
  const corner = page.getByRole('button', { name: 'Top right' });
  const save = page.getByRole('button', { name: 'Save', exact: true });
  await expect(save).toBeDisabled();
  await corner.click();
  await page.getByLabel('Opacity', { exact: true }).fill('0.7');
  let release!: () => void;
  state.selectionReadGate = new Promise<void>((resolve) => {
    release = resolve;
  });
  try {
    await colour.click();
    await expect.poll(() => state.templateChanges).toBe(1);
    await expect(page.getByText(/Selection unconfirmed/i)).toHaveCount(0);
    await expect(layout).toBeVisible();
    await expect(corner).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Opacity', { exact: true })).toHaveValue('0.7');
    await expect(save).toBeDisabled();
  } finally {
    state.selectionReadGate = null;
    release();
  }
  await expect(layout.locator('[data-template="compact-twitch"]')).toBeVisible();
  await save.click();
  const savedButton = page.getByRole('button', { name: 'Saved', exact: true });
  await expect(savedButton).toBeDisabled();
  await expect(savedButton.locator('svg.lucide-check')).toBeVisible();
  await expect(page.getByText('Display settings confirmed.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Bottom right' }).click();
  await expect(save).toBeEnabled();
  await expect(savedButton).toHaveCount(0);
  expect(state.templateChanges).toBe(1);
  expect(state.saved).toEqual([
    {
      expectedVersion: 2,
      styles: { position: 'top_right', scale: 1, opacity: 0.7, marginX: 24, marginY: 24 },
    },
  ]);
  expect(state.preferences.streamDelaySeconds).toBe(10);
});

async function openUrl(page: Page) {
  await page.getByRole('button', { name: 'OBS link settings', exact: true }).click();
  return page.getByRole('dialog', { name: 'Overlay URL', exact: true });
}

test('one click issues an OBS link and reopening it keeps the same grant', async ({ page }) => {
  const state = await owner(page, false);
  state.issueFailure = 503;
  expect(state.issued).toBe(0);
  const dialog = await openUrl(page);
  await expect(dialog.getByRole('alert')).toContainText('Darve can’t create the link right now');
  state.issueFailure = null;
  await dialog.getByRole('button', { name: 'Retry getting OBS link' }).click();
  await expect(dialog.getByLabel('OBS link', { exact: true })).toBeVisible();
  expect(state.issued).toBe(2);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await openUrl(page);
  await expect(dialog.getByLabel('OBS link', { exact: true })).toBeVisible();
  expect(state.issued).toBe(2);
  await page.reload();
  await expect(page.getByRole('button', { name: 'OBS link settings', exact: true })).toBeEnabled();
  await expect(dialog).toHaveCount(0);
  expect(state.issued).toBe(2);
});

for (const failure of ['network', 500, 'malformed-503'] as const) {
  test(`OBS link creation stays locked after ${failure} and layout save`, async ({ page }) => {
    const state = await owner(page, false);
    state.issueFailure = failure;
    const dialog = await openUrl(page);
    const create = dialog.getByRole('button', { name: 'Create link' });
    const warning = dialog
      .getByRole('alert')
      .filter({ hasText: 'Darve couldn’t confirm whether a new URL was created.' });
    await expect(warning).toBeVisible();
    await expect(create).toBeDisabled();
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    await page.getByRole('button', { name: 'Top right' }).click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeDisabled();
    await openUrl(page);
    await expect(warning).toBeVisible();
    await expect(create).toBeDisabled();
    expect(state.issued).toBe(1);
  });
}

test('replacement preserves access on issue failure and retries revocation of the previous URL independently', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const state = await owner(page);
  const dialog = await openUrl(page);
  const field = dialog.getByLabel('OBS link', { exact: true });
  await expect(field).toHaveAttribute('type', 'password');

  const replace = dialog.getByRole('button', { name: 'Replace URL', exact: true });
  await replace.hover();
  await expect(
    dialog.getByRole('tooltip', { name: 'Get a new link and disable this one.' }),
  ).toBeVisible();
  const before = await dialog.boundingBox();
  const arrows = replace.locator('.obs-replace-link__arrows');
  await expect(arrows).toHaveCSS('transform', 'none');
  await replace.click();
  await expect(arrows).toHaveCSS('transform', 'none');
  await expect(arrows).toHaveCSS('animation-name', 'none');
  expect(
    await arrows.evaluate((node) => parseFloat(getComputedStyle(node).transitionDuration)),
  ).toBeLessThan(0.001);
  const confirmation = dialog.getByRole('region', { name: 'Replace link?' });
  const confirm = confirmation.getByRole('button', { name: 'Yes' });
  const no = confirmation.getByRole('button', { name: 'No' });
  await expect(no).toBeFocused();
  const [yesBox, noBox] = await Promise.all([confirm.boundingBox(), no.boundingBox()]);
  expect(yesBox!.x).toBeLessThan(noBox!.x);
  const prompt = await confirmation.boundingBox();
  expect(prompt!.x + prompt!.width / 2).toBeCloseTo(before!.x + before!.width / 2);
  expect(prompt!.y + prompt!.height / 2).toBeCloseTo(before!.y + before!.height / 2);
  expect(await dialog.boundingBox()).toEqual(before);
  await expect(field).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  await confirmation.getByRole('button', { name: 'No' }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(replace).toBeFocused();
  expect(await dialog.boundingBox()).toEqual(before);
  expect(state.issuedIds).toHaveLength(1);
  await replace.click();
  state.issueFailure = 503;
  await confirm.click();
  await expect(dialog.getByRole('alert')).toContainText('Darve can’t create the link right now');
  expect(state.revoked).toEqual([]);
  expect(state.issuedIds).toHaveLength(1);

  state.issueFailure = null;
  state.revokeUnavailable = true;
  let finishRevoke!: () => void;
  state.revokeGate = new Promise<void>((resolve) => {
    finishRevoke = resolve;
  });
  try {
    await confirm.click();
    await expect.poll(() => state.issuedIds.length).toBe(2);
    await expect(confirmation).toBeVisible();
    await expect(confirm).toHaveAttribute('aria-busy', 'true');
    await expect(arrows).toHaveCSS('animation-name', 'none');
  } finally {
    finishRevoke();
    state.revokeGate = null;
  }
  await expect(dialog.getByRole('alert')).toContainText('The previous URL may still work');
  await expect(field).toHaveAttribute('type', 'password');
  await expect(replace).toBeDisabled();
  expect(state.issuedIds).toHaveLength(2);

  state.revokeUnavailable = false;
  await dialog.getByRole('button', { name: 'Retry revoking previous URL' }).click();
  await expect(dialog.getByRole('status')).toContainText('Previous URL revoked.');
  await expect(replace.locator('svg.lucide-check')).toBeVisible();
  await expect(replace).toHaveAttribute('data-replaced', 'true');
  await expect(arrows).toHaveCSS('animation-name', 'none');
  expect(await dialog.boundingBox()).toEqual(before);
  expect(state.revoked).toEqual([state.issuedIds[0]]);
  expect(state.issued).toBe(3);

  await expect(confirmation).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Revoke URL', exact: true })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(arrows).toHaveCSS('animation-name', 'obs-link-replaced');
  await expect(arrows).toHaveCSS('animation-duration', '0.65s');
});

test('synthetic private OBS access uses explicit Copy and Show controls', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (value: string) => {
          (window as unknown as { copiedObs: string }).copiedObs = value;
          return Promise.resolve();
        },
      },
    }),
  );
  const state = await owner(page);
  const dialog = await openUrl(page);
  await expect(page.getByLabel('OBS link', { exact: true })).toHaveAttribute('type', 'password');
  const copy = dialog.getByRole('button', { name: 'Copy' });
  await expect(copy).toBeVisible();
  await dialog.evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished));
  });
  const before = await dialog.boundingBox();
  await copy.click();
  const copied = dialog.getByRole('button', { name: 'Copied' });
  await expect(copied.locator('svg.lucide-check')).toBeVisible();
  await expect(copied).toBeFocused();
  expect(await dialog.boundingBox()).toEqual(before);
  expect(await page.evaluate(() => (window as unknown as { copiedObs: string }).copiedObs)).toBe(
    `${origin}/overlay/${displayId}#grant=${'s'.repeat(43)}`,
  );
  await page.getByRole('button', { name: 'Show private link' }).click();
  await expect(page.getByLabel('OBS link', { exact: true })).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide private link' }).click();
  await expect(page.getByLabel('OBS link', { exact: true })).toHaveAttribute('type', 'password');
  expect(state.issued).toBe(1);
});
test('synthetic blocked clipboard explains the visible private-link fallback without issuing another grant', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: () => Promise.reject(new Error('Synthetic denied clipboard')),
      },
    }),
  );
  const state = await owner(page);
  const dialog = await openUrl(page);
  await dialog.getByRole('button', { name: 'Copy' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Clipboard access is unavailable' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Show private link' }).click();
  await expect(page.getByLabel('OBS link', { exact: true })).toHaveAttribute('type', 'text');
  expect(state.issued).toBe(1);
});
test('synthetic OBS settings support keyboard, 320px reflow, reduced motion and accessible controls', async ({
  page,
}) => {
  await owner(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const dropdown = page.getByRole('button', { name: /^Style ·/ });
  await expect(dropdown).toBeEnabled();
  await dropdown.press('ArrowDown');
  const list = page.getByRole('listbox', { name: 'Style' });
  await expect(list.getByRole('option', { name: 'Compact' })).toBeFocused();
  await expect(list.getByText('Active')).toBeVisible();
  const locked = list.getByRole('option', { name: 'Glass' });
  await expect(locked).toHaveAttribute('disabled', '');
  await expect(locked.getByText('Locked')).toBeVisible();
  await list.getByRole('option', { name: 'Compact' }).press('Escape');
  await expect(dropdown).toBeFocused();
  await expect(page.getByRole('button', { name: 'Setup guide' })).toHaveCount(0);
  const getLink = page.getByRole('button', { name: 'OBS link settings', exact: true });
  const linkBounds = await getLink.boundingBox();
  const preview = await page
    .getByRole('group', { name: 'Stream preview 1920 by 1080' })
    .boundingBox();
  const saved = await page.getByRole('button', { name: 'Save', exact: true }).boundingBox();
  expect(linkBounds!.y).toBeCloseTo(saved!.y);
  expect(linkBounds!.x).toBeGreaterThan(saved!.x + saved!.width);
  expect(saved!.y).toBeGreaterThan(preview!.y + preview!.height);
  expect(saved!.width).toBeGreaterThan(linkBounds!.width);
  expect(linkBounds!.x + linkBounds!.width - saved!.x).toBeCloseTo(preview!.width);
  await getLink.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Overlay URL' });
  const field = dialog.getByLabel('OBS link', { exact: true });
  await expect(field).toHaveAttribute('type', 'password');
  await expect(dialog).toHaveCSS('animation-name', 'none');
  const [input, eye, copy, title, close, replace] = await Promise.all(
    [
      field,
      dialog.getByRole('button', { name: 'Show private link' }),
      dialog.getByRole('button', { name: 'Copy' }),
      dialog.getByRole('heading'),
      dialog.getByRole('button', { name: 'Close dialog' }),
      dialog.getByRole('button', { name: 'Replace URL' }),
    ].map((element) => element.boundingBox()),
  );
  expect(eye!.x).toBeGreaterThan(input!.x + input!.width);
  expect(Math.abs(eye!.y + eye!.height - (input!.y + input!.height))).toBeLessThan(2);
  expect(replace!.y).toBeCloseTo(eye!.y);
  expect(replace!.x).toBeGreaterThan(eye!.x + eye!.width);
  expect(copy!.y - (input!.y + input!.height)).toBeGreaterThan(16);
  expect(close!.width).toBeCloseTo(close!.height);
  expect(close!.y + close!.height / 2).toBeCloseTo(title!.y + title!.height / 2);
  await dialog.getByRole('button', { name: 'Close dialog' }).press('Escape');
  await expect(page.getByRole('button', { name: 'OBS link settings', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});
test('production isolated entry stays transparent without credentials and never loads creator navigation', async ({
  page,
}) => {
  const paths: string[] = [];
  page.on('request', (request) => paths.push(request.url()));
  await page.goto(`http://127.0.0.1:4173/overlay/${displayId}#grantId=${grantId}`);
  await expect(page.locator('[data-obs-phase="unavailable"]')).toHaveCount(1);
  await expect(page.getByRole('navigation')).toHaveCount(0);
  expect(
    paths.some(
      (path) =>
        path.includes('/api/session') ||
        path.includes('landing') ||
        path.includes('workspace-layout'),
    ),
  ).toBe(false);
});

test('M4-1 OBS countdown follows the server extended viewer end', async ({ page }) => {
  const frame = await display(page),
    now = Date.parse(frame.serverTime);
  frame.data = {
    ...frame.data,
    version: frame.data.version + 1,
    presentationState: 'collecting',
    reviewState: 'collecting',
    challengeId: null,
    challenge: null,
    qrPayload: null,
    collectionClosesAt: new Date(now + 20_000).toISOString(),
  };
  await page.evaluate((f) => window.syntheticOverlay.emit(f), frame);
  await expect(page.getByLabel('Collection time remaining')).toHaveText('0:20');
  await page.clock.fastForward(10_000);
  await expect(page.getByLabel('Collection time remaining')).toHaveText('0:10');
  // Keep authoritative stream freshness while advancing through the delayed tail.
  frame.serverTime = new Date(now + 10_000).toISOString();
  frame.data.version += 1;
  await page.evaluate((f) => window.syntheticOverlay.emit(f), frame);
  await page.clock.fastForward(9_000);
  await expect(page.getByLabel('Collection time remaining')).toHaveText('0:01');
  frame.serverTime = new Date(now + 20_000).toISOString();
  frame.data = {
    ...frame.data,
    version: frame.data.version + 1,
    presentationState: 'collection_closed',
    reviewState: 'closing',
    collectionClosesAt: null,
  };
  await page.evaluate((f) => window.syntheticOverlay.emit(f), frame);
  await expect(page.getByLabel('Collection time remaining')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ideas closed' })).toBeVisible();
});
