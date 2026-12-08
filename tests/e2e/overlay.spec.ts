import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import jsQR from 'jsqr';
import { catalogueTemplate } from '../../src/entities/overlay-template/index';
import {
  acceptedFrame,
  displayId,
  foreignId,
  grantId,
} from '../../src/services/realtime/fixtures.test-support';
import { OverlaySnapshotV2ResponseSchema } from '../../src/services/contracts/index';
import {
  syntheticReportingSession,
  reportingChallenge,
} from '../../src/services/reporting/fixture.test-helper';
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
  const state = {
    issued: 0,
    hasDisplay: withDisplay,
    issueFailure: null as 500 | 503 | 'network' | 'malformed-503' | null,
    selected: [] as unknown[],
    saved: [] as unknown[],
    revoked: 0,
    selection: {
      displayId,
      version: 1,
      roundId: null as string | null,
      challengeId: null as string | null,
    },
    preferences: frame.data.preferences,
    stale: false,
    issueDisplayId: displayId,
    selectedDisplayIds: [] as string[],
    readFailure: null as 'selection' | 'preferences' | 'history' | null,
    heldRead: null as 'selection' | 'preferences' | 'history' | null,
    readGate: null as Promise<void> | null,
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
    const target =
      url.pathname === '/api/challenges'
        ? 'history'
        : url.pathname === '/api/overlay-preferences'
          ? 'preferences'
          : /^\/api\/overlay-displays\/[^/]+$/.test(url.pathname)
            ? 'selection'
            : null;
    if (method === 'GET' && target) {
      if (state.heldRead === target && state.readGate) await state.readGate;
      if (state.readFailure === target) {
        await route.abort('failed');
        return;
      }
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
          templates: [
            {
              id: 'standalone',
              displayName: 'Standalone',
              assetVersion: 1,
              available: true,
              amount: '0',
              priceRevision: 1,
              owned: true,
              ownershipState: 'owned',
              palette: null,
            },
          ],
        }),
      );
      return;
    }
    if (url.pathname === '/api/template-preferences') {
      await reply(route, envelope(state.preferences.template));
      return;
    }
    if (url.pathname === '/api/challenges') {
      await reply(route, envelope({ items: [reportingChallenge()], nextCursor: null }));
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
      state.selection = { ...state.selection, displayId: state.issueDisplayId };
      await reply(
        route,
        envelope({
          id: grantId,
          displayId: state.issueDisplayId,
          expiresAt: null,
          selection: state.selection,
          presentationUrl: `${origin}/overlay/${state.issueDisplayId}#grant=${'s'.repeat(43)}`,
        }),
        201,
      );
      return;
    }
    if (url.pathname.startsWith('/api/overlay-grants/')) {
      state.revoked++;
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    if (url.pathname.endsWith('/selection')) {
      state.selected.push(request.postDataJSON());
      state.selectedDisplayIds.push(url.pathname.split('/')[3]);
      if (state.stale) {
        await reply(
          route,
          {
            schemaVersion: 1,
            serverTime: frame.serverTime,
            error: {
              code: 'STALE_VERSION',
              message: 'private',
              requestId: 'test',
              retryable: false,
              retryAfterSeconds: null,
              issues: [],
              refetch: null,
            },
          },
          409,
        );
        return;
      }
      state.selection = {
        ...request.postDataJSON(),
        displayId: state.selection.displayId,
        version: 2,
      } as typeof state.selection;
      delete (state.selection as Record<string, unknown>).expectedVersion;
      await reply(route, envelope(state.selection));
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

test('synthetic OBS refresh with no owner display reads settings without creating a display', async ({
  page,
}) => {
  const state = await owner(page, false);
  await expect(page.getByRole('heading', { name: 'Design & position', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Refresh display and settings' }).click();
  await expect(page.getByRole('heading', { name: 'Design & position', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Refresh display and settings' })).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(state.issued).toBe(0);
  expect(state.selected).toEqual([]);
  expect(state.saved).toEqual([]);
});

for (const target of ['selection', 'preferences', 'history'] as const) {
  test(`synthetic OBS ${target} recovery withdraws cached actions during pending and failed reads`, async ({
    page,
  }, info) => {
    const state = await owner(page);
    if (info.project.name.startsWith('mobile'))
      await page.setViewportSize({ width: 320, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Review for display' }).click();
    await page.getByRole('checkbox', { name: /Show this selection/ }).check();
    await page.getByLabel('Opacity', { exact: true }).fill('0.7');
    await page.getByRole('checkbox', { name: /Apply these settings/ }).check();
    let release!: () => void;
    state.heldRead = target;
    state.readFailure = target;
    state.readGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hiddenControl = page.getByRole('button', {
      name:
        target === 'preferences'
          ? 'Save display settings'
          : target === 'selection'
            ? 'Show idle display'
            : 'Review for display',
      exact: true,
    });
    try {
      await page.getByRole('button', { name: 'Refresh display and settings' }).click();
      await expect(
        page.getByRole('status').filter({
          hasText:
            target === 'selection'
              ? 'Checking current display selection'
              : target === 'preferences'
                ? 'Checking display appearance'
                : 'Checking available challenges',
        }),
      ).toBeVisible();
      if (target !== 'selection')
        await expect(page.getByText('Current display: idle · version 1')).toBeVisible();
      await expect(hiddenControl).toHaveCount(0);
      state.readGate = null;
      release();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByText(/A link may have been issued/)).toHaveCount(0);
      await expect(hiddenControl).toHaveCount(0);
      expect(state.selected).toEqual([]);
      expect(state.saved).toEqual([]);
      expect(state.issued).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      expect(
        (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze())
          .violations,
      ).toEqual([]);
      if (process.env.F01_RECOVERY_CAPTURE_DIR) {
        await mkdir(process.env.F01_RECOVERY_CAPTURE_DIR, { recursive: true });
        await page.getByRole('main').focus();
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: join(
            process.env.F01_RECOVERY_CAPTURE_DIR,
            target + '-unavailable-' + info.project.name + '.png',
          ),
          fullPage: true,
        });
      }
      state.readFailure = null;
      state.heldRead = null;
      await page.getByRole('button', { name: 'Refresh display and settings' }).focus();
      await page.keyboard.press('Enter');
      await expect(hiddenControl).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(page.getByRole('checkbox', { name: /Apply these settings/ })).not.toBeChecked();
      await expect(page.getByLabel('Opacity', { exact: true })).toHaveValue('1');
      await page.getByRole('button', { name: 'Review for display' }).click();
      await expect(page.getByRole('checkbox', { name: /Show this selection/ })).not.toBeChecked();
      expect(state.selected).toEqual([]);
      expect(state.saved).toEqual([]);
    } finally {
      release();
    }
  });
}

test('synthetic OBS display changes cannot carry a checked selection review into another display with the same version', async ({
  page,
}) => {
  const state = await owner(page);
  await page.getByRole('button', { name: 'Review for display' }).click();
  await page.getByRole('checkbox', { name: /Show this selection/ }).check();
  state.issueDisplayId = foreignId;
  await page.getByRole('checkbox', { name: /I understand this read-only link/ }).check();
  await page.getByRole('button', { name: 'Create overlay URL' }).click();
  await expect(page.getByLabel('Private browser-source URL')).toHaveValue(new RegExp(foreignId));
  await expect(page.getByText('Current display: idle · version 1')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm display selection' })).toHaveCount(0);
  expect(state.selected).toEqual([]);
  await page.getByRole('button', { name: 'Review for display' }).click();
  await expect(page.getByRole('checkbox', { name: /Show this selection/ })).not.toBeChecked();
  await page.getByRole('checkbox', { name: /Show this selection/ }).check();
  await page.getByRole('button', { name: 'Confirm display selection' }).click();
  await expect.poll(() => state.selectedDisplayIds).toEqual([foreignId]);
  const challenge = reportingChallenge();
  expect(state.selected).toEqual([
    {
      roundId: challenge.roundId,
      challengeId: challenge.id,
      expectedVersion: 1,
    },
  ]);
});
test('OBS link remains blocked until reviewed and a 503 can be retried', async ({ page }) => {
  const state = await owner(page, false);
  state.issueFailure = 503;
  const create = page.getByRole('button', { name: 'Create overlay URL' });
  await expect(create).toBeDisabled();
  await expect(create).toHaveCSS('opacity', '0.45');
  await expect(page.getByText('Tick the box above to enable link creation.')).toBeVisible();
  await expect(page.getByText(/shorter address only works in the same OBS browser/)).toBeVisible();
  await page.getByRole('checkbox', { name: /I understand this read-only link/ }).check();
  await create.click();
  await expect(page.getByRole('alert')).toContainText(
    'Darve can’t create the link right now, try again.',
  );
  const retry = page.getByRole('button', { name: 'Try creating the OBS link again' });
  await expect(retry).toBeEnabled();
  state.issueFailure = null;
  await retry.click();
  await expect(page.getByLabel('Private browser-source URL')).toBeVisible();
  expect(state.issued).toBe(2);
  await page.reload();
  await expect(page.getByText('Current display: idle · version 1')).toBeVisible();
  await expect(page.getByText('Existing display ID')).toHaveCount(0);
  await expect(page.getByLabel('Private browser-source URL')).toHaveCount(0);
  expect(state.issued).toBe(2);
});
for (const failure of ['network', 500, 'malformed-503'] as const) {
  test(`OBS link creation stays locked after ${failure} and display refresh`, async ({ page }) => {
    const state = await owner(page, false);
    state.issueFailure = failure;
    await page.getByText('Create an overlay URL to set up your first display.').waitFor();
    const create = page.getByRole('button', { name: 'Create overlay URL' });
    await page.getByRole('checkbox', { name: /I understand this read-only link/ }).check();
    await create.click();
    const warning = page
      .getByRole('alert')
      .filter({ hasText: 'The result is unconfirmed. Refresh the current display' });
    await expect(warning).toBeVisible();
    await expect(create).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Try creating the OBS link again' })).toHaveCount(
      0,
    );

    state.hasDisplay = true;
    await page.getByRole('button', { name: 'Refresh display and settings' }).click();
    await expect(page.getByText('Current display: idle · version 1')).toBeVisible();
    await expect(warning).toBeVisible();
    await expect(create).toBeDisabled();
    expect(state.issued).toBe(1);
  });
}
test('a stale display link still selects the accepted challenge on the owner’s display', async ({
  page,
}) => {
  const state = await owner(page);
  await page.goto(origin + '/tests/fixtures/creator.html?view=obs&displayId=' + foreignId);
  await page.getByRole('button', { name: 'Review for display' }).click();
  await page.getByRole('checkbox', { name: /Show this selection/ }).check();
  await page.getByRole('button', { name: 'Confirm display selection' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Display selection confirmed.' }),
  ).toBeVisible();
  expect(state.selectedDisplayIds).toEqual([displayId]);
  await page.reload();
  await expect(page.getByText(/Current display: challenge/)).toBeVisible();
});
test('synthetic owner controls never issue on mount and require separate review for link, selection and settings', async ({
  page,
}) => {
  const state = await owner(page);
  expect(state.issued).toBe(0);
  await page.getByRole('checkbox', { name: /I understand this read-only link/ }).check();
  await page.getByRole('button', { name: 'Create overlay URL' }).click();
  await expect(page.getByLabel('Private browser-source URL')).toHaveValue(/#grant=/);
  expect(state.issued).toBe(1);
  await expect(page.getByRole('button', { name: 'Create overlay URL' })).toBeDisabled();
  await page.getByRole('button', { name: 'Review for display' }).click();
  await expect(page.getByRole('button', { name: 'Confirm display selection' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Show this selection/ }).check();
  await page.getByRole('button', { name: 'Confirm display selection' }).click();
  await expect.poll(() => state.selected.length).toBe(1);
  await page.getByLabel('Opacity', { exact: true }).fill('0.7');
  await page.getByRole('checkbox', { name: /Apply these settings/ }).check();
  await page.getByRole('button', { name: 'Save display settings' }).click();
  await expect.poll(() => state.saved.length).toBe(1);
  await page.getByRole('checkbox', { name: /Revoke this link/ }).check();
  await page.getByRole('button', { name: 'Revoke OBS link' }).click();
  await expect.poll(() => state.revoked).toBe(1);
  await expect(page.getByLabel('Private browser-source URL')).toHaveCount(0);
});
test('synthetic private OBS access uses explicit Copy and Show controls without copying the public donation URL', async ({
  page,
}) => {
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
  await page.getByRole('checkbox', { name: /I understand this read-only link/ }).check();
  await page.getByRole('button', { name: 'Create overlay URL' }).click();
  await expect(page.getByLabel('Private browser-source URL')).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Copy private OBS link' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Private OBS link copied' }),
  ).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { copiedObs: string }).copiedObs)).toBe(
    `${origin}/overlay/${displayId}#grant=${'s'.repeat(43)}`,
  );
  await page.getByRole('button', { name: 'Show private link' }).click();
  await expect(page.getByLabel('Private browser-source URL')).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Hide private link' }).click();
  await expect(page.getByLabel('Private browser-source URL')).toHaveAttribute('type', 'password');
  const viewer = page.getByRole('textbox', { name: 'Public viewer link' });
  await expect(viewer).not.toBeEditable();
  await expect(viewer).toHaveValue('https://example.test/s/synthetic-creator');
  await page.getByRole('button', { name: 'Copy viewer link' }).click();
  await expect(page.getByText('Viewer link copied.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { copiedObs: string }).copiedObs)).toBe(
    'https://example.test/s/synthetic-creator',
  );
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
  await page.getByRole('checkbox', { name: /I understand this read-only link/ }).check();
  await page.getByRole('button', { name: 'Create overlay URL' }).click();
  await page.getByRole('button', { name: 'Copy private OBS link' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Clipboard access is unavailable' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Show private link' }).click();
  await expect(page.getByLabel('Private browser-source URL')).toHaveAttribute('type', 'text');
  expect(state.issued).toBe(1);
});
test('synthetic stale selection requires refreshed renewed review without an automatic command replay', async ({
  page,
}) => {
  const state = await owner(page);
  state.stale = true;
  await page.getByRole('button', { name: 'Review for display' }).click();
  await page.getByRole('checkbox', { name: /Show this selection/ }).check();
  await page.getByRole('button', { name: 'Confirm display selection' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'display changed' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm display selection' })).toHaveCount(0);
  expect(state.selected.length).toBe(1);
  state.stale = false;
  await page.getByRole('button', { name: 'Retry display selection' }).click();
  await page.getByRole('button', { name: 'Review for display' }).click();
  await expect(page.getByRole('button', { name: 'Confirm display selection' })).toBeDisabled();
  await page.getByRole('checkbox', { name: /Show this selection/ }).check();
  await page.getByRole('button', { name: 'Confirm display selection' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Display selection confirmed.' }),
  ).toBeVisible();
  expect(state.selected.length).toBe(2);
});
test('synthetic OBS settings support keyboard, 320px reflow, reduced motion and accessible controls', async ({
  page,
}) => {
  await owner(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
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

test('M4-1 OBS settings save integer stream delay and preserve it on refresh', async ({ page }) => {
  const state = await owner(page);
  const input = page.getByLabel('Stream delay (seconds)', { exact: true });
  await expect(input).toHaveValue('0');
  await input.fill('31');
  await expect
    .poll(() => input.evaluate((el) => (el as HTMLInputElement).validity.rangeOverflow))
    .toBe(true);
  await input.fill('0.5');
  await expect
    .poll(() => input.evaluate((el) => (el as HTMLInputElement).validity.stepMismatch))
    .toBe(true);
  await input.fill('10');
  await page.getByRole('checkbox', { name: /Apply these settings/ }).check();
  await page.getByRole('button', { name: 'Save display settings' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Display settings confirmed.' }),
  ).toBeVisible();
  expect(state.saved[0]).toMatchObject({ streamDelaySeconds: 10 });
  await page.getByRole('button', { name: 'Refresh display and settings' }).click();
  await expect(input).toHaveValue('10');
  await input.fill('0');
  await page.getByRole('checkbox', { name: /Apply these settings/ }).check();
  await page.getByRole('button', { name: 'Save display settings' }).click();
  await expect.poll(() => state.saved.length).toBe(2);
  expect(state.saved[1]).toMatchObject({ streamDelaySeconds: 0 });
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
