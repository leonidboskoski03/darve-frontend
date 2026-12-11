import { randomBytes, randomUUID } from 'node:crypto';
import { basename } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import * as c from '@darve/contracts';
import { registeredTemplates } from '../../src/entities/overlay-template/registry';
import {
  connectionFixture,
  discoveryFixture,
  ids,
  roundFixture,
  syntheticSession,
} from '../../src/services/collection/fixture.test-helper';
import { contributionIds } from '../../src/services/contributions/fixture.test-helper';
import {
  makeEvent,
  wireEvent,
  displayId,
  grantId,
} from '../../src/services/realtime/fixtures.test-support';
import { wire } from '../../src/services/realtime/analysis-live.test-support';
import {
  analyticsFixture,
  dashboardFixture,
  seriesFixture,
  declarationFixture,
  reportingChallenge,
  reportingIds,
} from '../../src/services/reporting/fixture.test-helper';
import {
  acceptancePolicyFixture,
  acceptedFixture,
  challengeFixture,
  reviewIds,
} from '../../src/services/suggestions/fixture.test-helper';
import * as support from '../../src/services/support/fixture.test-helper';
import {
  analysisEvents,
  defaultOverlay,
  emptyReview,
  envelope,
  overlay,
  page,
  publicChallenge,
  receipt,
  review,
  PREVIEW_PREPARE_MS,
  round,
  timedRound,
  streamer,
  time,
  titles,
} from './fixtures';
import {
  isDesignState,
  showsCollectedIdeas,
  showsHistoryExamples,
  states,
  type DesignState,
} from './states';

type Schema<T = unknown> = { parse(input: unknown): T };
const stateCookie = 'darve_design_state';
const supportTicket = support.ticket();
const session = { ...syntheticSession, user: { ...syntheticSession.user, displayName: streamer } };
const signedOut = { authenticated: false, user: null, expiresAt: null, csrfToken: null };
const baseTerms = session.user.termsStatus;
const payoutSchemas = {
  stripe: c.StripeReceivingResponseSchema,
  paypal: c.PayPalReceivingResponseSchema,
};

type PayoutStatus = ReturnType<
  (typeof payoutSchemas)[keyof typeof payoutSchemas]['parse']
>['data']['state'];
type PreviewPayout = [state: PayoutStatus, version: number | null, country: string | null];
const payoutScenarios: Partial<
  Record<DesignState, Record<keyof typeof payoutSchemas, PreviewPayout>>
> = {
  payoutsConnect: { stripe: ['not_connected', null, null], paypal: ['revoked', 2, null] },
  payoutsSetup: { stripe: ['restricted', 2, 'PL'], paypal: ['pending', 2, 'PL'] },
  payoutsVerify: { stripe: ['reconciliation_required', 2, null], paypal: ['pending', 2, null] },
  payoutsExpired: { stripe: ['unavailable', 2, 'PL'], paypal: ['unavailable', 2, 'PL'] },
  payoutsOffline: { stripe: ['unconfigured', null, null], paypal: ['not_connected', null, null] },
};

async function readBody(request: IncomingMessage): Promise<unknown> {
  let raw = '';
  for await (const part of request) {
    raw += String(part);
    if (raw.length > 16_384) throw new Error('Design request exceeds size limit.');
  }
  return JSON.parse(raw);
}

function stream(response: ServerResponse, frames: string) {
  response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
  response.write(frames || ': connected\n\n');
  const timer = setInterval(() => response.write(': heartbeat\n\n'), 5_000);
  response.once('close', () => clearInterval(timer));
}

function liveChallenge(mode: DesignState) {
  if (
    mode !== 'dashboardGoalNotReached' &&
    mode !== 'dashboardGoalReached' &&
    mode !== 'dashboardCompleted'
  )
    return null;
  const challenge = reportingChallenge();
  challenge.id = reportingIds.challenge;
  challenge.terms.text = 'Design a postcard from a fictional city';
  challenge.terms.goal = { amountMinor: '1000', currency: 'EUR' };
  challenge.terms.fundingClosesAt = time(1_800_000);
  challenge.authors = [{ provider: 'twitch', displayName: 'mossandink' }];
  if (mode === 'dashboardGoalReached' || mode === 'dashboardCompleted') {
    challenge.funding.state = 'funded';
    challenge.funding.confirmedGross = '1000';
    challenge.funding.eligibleGross = '1000';
    challenge.funding.remainingContributions = '0';
    challenge.funding.goalReachedAt = time(-60_000);
    challenge.funding.checkoutAvailability = { available: false, reasonCode: 'goal_reached' };
    challenge.performance.state = 'awaiting_performance';
    if (mode === 'dashboardCompleted') {
      challenge.performance.state = 'declared_complete';
      challenge.performance.declaredAt = time(-20 * 60_000);
      challenge.performance.revision = 2;
      challenge.performance.declarationId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
      challenge.performance.streamContextStatus = 'confirmed_original_broadcast';
    }
  } else {
    challenge.funding.state = 'pending';
    challenge.funding.confirmedGross = '0';
    challenge.funding.eligibleGross = '0';
    challenge.funding.remainingContributions = '1000';
    challenge.funding.goalReachedAt = null;
    challenge.funding.checkoutAvailability = { available: true };
    challenge.performance.state = 'awaiting_funding';
  }
  return challenge;
}

const previewTemplates = registeredTemplates();
const compact = previewTemplates.find(({ id }) => id === 'darve_compact')!;

function createScenario(mode: DesignState) {
  return {
    mode,
    connectionsFailure: mode === 'connectionsError',
    payouts: { ...payoutScenarios[mode] },
    // Preview handoffs: a started provider setup "finishes" a few seconds later, as if the creator
    // completed it in the provider's tab.
    payoutHandoffs: {} as Partial<Record<keyof typeof payoutSchemas, { flow: string; at: number }>>,
    termsAccepted: mode !== 'wizardWelcome' && mode !== 'wizardTerms',
    overlayLink: null as { id: string; presentationUrl: string } | null,
    overlayIssued: !['wizardWelcome', 'wizardTerms', 'wizardOverlay', 'overlayFirstSetup'].includes(
      mode,
    ),
    loggedOut: false,
    activeRound: null as 'collecting' | 'closed' | null,
    // Set by Start in the preview: drives preparing → collecting → closed on later reads.
    offlineSince: null as number | null,
    startedRound: null as null | {
      at: number;
      duration: number;
      pin: boolean;
      context: string | null;
    },
    ideas: showsCollectedIdeas(mode) ? review() : emptyReview(),
    liveChallenge: liveChallenge(mode),
    completedChallenges: [] as ReturnType<typeof reportingChallenge>[],
    preferences: (() => {
      const preferences = defaultOverlay().preferences;
      if (!('template' in preferences)) return preferences;
      return {
        ...preferences,
        styles: {
          ...preferences.styles,
          marginX: 0,
          marginY: 0,
        },
        template: {
          ...preferences.template,
          templateId: compact.id,
          assetVersion: compact.version,
          available: true,
          renderer: { key: compact.key, hash: compact.hash },
        },
      };
    })(),
    selection: {
      displayId,
      version: 1,
      roundId: ids.round as string | null,
      challengeId: null as string | null,
    },
    startedReceipt: null as ReturnType<typeof c.CheckoutResponseSchema.parse>['data'] | null,
    embeddedPaid: false,
  };
}

export function designPreview(origin: string): Plugin {
  const scenarios = new Map<string, ReturnType<typeof createScenario>>();

  async function handle(request: IncomingMessage, response: ServerResponse, next: () => void) {
    const url = new URL(request.url ?? '/', origin);
    const { pathname: path } = url;
    const method = request.method ?? 'GET';
    const cookie = request.headers.cookie
      ?.split('; ')
      .find((part) => part.startsWith(stateCookie + '='));
    const browserId = cookie?.slice(stateCookie.length + 1) ?? randomUUID();
    const existing = scenarios.get(browserId);
    const preview = existing ?? createScenario('dashboard');
    const mode = preview.mode;
    if (!existing && request.headers.accept?.includes('text/html')) {
      scenarios.set(browserId, preview);
      response.setHeader(
        'Set-Cookie',
        stateCookie + '=' + browserId + '; Path=/; HttpOnly; SameSite=Strict',
      );
    }

    const send = (schema: Schema, data: unknown, status = 200) => {
      const wireData = schema.parse(data);
      response.writeHead(status, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      });
      response.end(JSON.stringify(wireData));
    };
    const reply = (schema: Schema, data: unknown, status = 200) =>
      send(schema, envelope(data), status);
    const empty = () => {
      response.writeHead(204);
      response.end();
    };
    const payoutStatus = (provider: keyof typeof payoutSchemas, details = false) => {
      const defaultReady = !mode.startsWith('wizard') || mode === 'wizardReady';
      const [state, version, country] =
        preview.payouts[provider] ??
        (defaultReady ? ['ready', 2, 'PL'] : ['not_connected', null, null]);
      const ready = state === 'ready';
      const expired = mode === 'payoutsExpired' && provider === 'stripe';
      const linked = country !== null && state !== 'pending';
      // The linked Stripe card in Continue setup demonstrates a provider response without a name.
      const accountName =
        linked && details && !(mode === 'payoutsSetup' && provider === 'stripe')
          ? provider === 'stripe'
            ? 'Avery Draws Studio'
            : 'Avery Draws'
          : undefined;
      return {
        environment: 'test',
        state,
        version,
        country,
        currencies: ready ? ['EUR', 'USD'] : [],
        observedAt: ready ? time() : expired ? time(-120_000) : null,
        validUntil: ready ? time(600_000) : expired ? time(-60_000) : null,
        ...(linked ? { accountLabel: provider === 'stripe' ? 'acct_…4F2a' : '…9k2Q' } : {}),
        ...(accountName ? { accountName } : {}),
        ...(provider === 'stripe' && state === 'restricted' ? { onboardingRequired: true } : {}),
        ...(provider === 'paypal' ? { walletActive: ready, cardsActive: false } : {}),
      };
    };
    const failure = (code: string, status: number) =>
      send(
        c.ErrorResponseSchema,
        {
          schemaVersion: 1,
          serverTime: time(),
          error: {
            code,
            message: 'This action is unavailable in the local design preview.',
            requestId: 'design-preview',
            retryable: false,
            retryAfterSeconds: null,
            issues: [],
            refetch: null,
          },
        },
        status,
      );

    if (path === '/__design/menu' && method === 'GET') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return response.end(JSON.stringify({ current: mode, states }));
    }
    if (path.startsWith('/__design/state/') && method === 'POST') {
      const value = path.slice('/__design/state/'.length);
      if (!isDesignState(value) || request.headers.origin !== origin)
        return failure('NOT_FOUND', 404);
      scenarios.set(browserId, createScenario(value));
      response.setHeader(
        'Set-Cookie',
        stateCookie + '=' + browserId + '; Path=/; HttpOnly; SameSite=Strict',
      );
      return empty();
    }
    if (path === '/__design/embedded-paid' && method === 'POST') {
      preview.embeddedPaid = true;
      scenarios.set(browserId, preview);
      return empty();
    }
    if (!path.startsWith('/api/')) return next();

    const termsStatus = preview.termsAccepted
      ? baseTerms
      : { ...baseTerms, status: 'required', acceptedVersion: null, acceptedAt: null };
    if (path === '/api/session' && method === 'GET')
      return send(
        c.SessionResponseSchema,
        preview.loggedOut ? signedOut : { ...session, user: { ...session.user, termsStatus } },
      );
    if (path === '/api/session/logout' && method === 'POST') {
      preview.loggedOut = true;
      return empty();
    }
    if (path === '/api/terms/current' && method === 'GET')
      return reply(c.TermsDocumentResponseSchema, {
        documentId: baseTerms.documentId,
        version: baseTerms.requiredVersion,
        classification: baseTerms.classification,
        contentHash: baseTerms.contentHash,
        content:
          'These sample terms show how Darve presents creator setup. This preview uses fictional accounts and payments.',
      });
    if (path === '/api/terms/acceptance' && method === 'POST') {
      c.TermsAcceptanceInputSchema.parse(await readBody(request));
      preview.termsAccepted = true;
      return reply(c.TermsAcceptanceResponseSchema, baseTerms);
    }
    if (path === '/api/connections' && method === 'GET') {
      if (preview.connectionsFailure) {
        // Development Strict Mode can cancel the first read before the page sees its response.
        await new Promise((resolve) => setTimeout(resolve, 300));
        if (response.destroyed) return;
        preview.connectionsFailure = false;
        return failure('SERVICE_UNAVAILABLE', 503);
      }
      if (mode === 'connectionsChecking') await new Promise((resolve) => setTimeout(resolve, 5000));
      if (mode === 'connectionsEmpty') return reply(c.ConnectionsResponseSchema, page([]));
      const available = { available: true, reasonCode: null };
      const botUnavailable = { available: false, reasonCode: 'BOT_UNCONFIGURED' };
      const renew = { available: false, reasonCode: 'REAUTHORIZATION_REQUIRED' };
      const linked = (provider: 'twitch' | 'kick' | 'youtube', id: string) => {
        const connection = connectionFixture(provider);
        connection.id = id;
        const channel = connection.channels[0];
        if (channel) {
          channel.displayName = streamer;
          channel.providerChannelId = 'synthetic-' + provider;
        }
        const reconnect = mode === 'connectionsReconnect' && provider !== 'twitch';
        return {
          ...connection,
          observedAt: time(),
          grantState: reconnect ? 'reauthorization_required' : connection.grantState,
          reauthorizationRequired: reconnect,
          capabilities: {
            ...connection.capabilities,
            chatRead: reconnect ? renew : available,
            chatWrite: reconnect
              ? renew
              : provider === 'twitch' && mode === 'connections'
                ? available
                : botUnavailable,
            liveContext: reconnect ? renew : available,
          },
        };
      };
      const accounts = [linked('twitch', ids.connection)];
      if (mode === 'connections' || mode === 'connectionsReconnect') {
        accounts.push(
          linked('youtube', 'e9980ca2-4049-4f1f-b65e-000000000001'),
          linked('kick', 'e9980ca2-4049-4f1f-b65e-000000000002'),
        );
      }
      return reply(c.ConnectionsResponseSchema, page(accounts));
    }
    if (path === '/api/connections/' + ids.connection + '/broadcasts' && method === 'GET') {
      // "Offline, then goes live": the first 12 s after the first look report no live stream.
      if (mode === 'dashboardGoLive') {
        preview.offlineSince ??= Date.now();
        if (Date.now() - preview.offlineSince < 12_000) {
          const offline = discoveryFixture();
          offline.data.items = [];
          offline.data.discovery.state = 'offline';
          return send(c.BroadcastsResponseSchema, offline);
        }
      }
      return send(c.BroadcastsResponseSchema, discoveryFixture());
    }

    const payoutMatch =
      /^\/api\/payment-accounts\/(stripe|paypal)(?:\/(refresh|reconcile|onboarding|oauth\/start))?$/.exec(
        path,
      );
    if (payoutMatch) {
      const provider = payoutMatch[1] as keyof typeof payoutSchemas;
      const action = payoutMatch[2];
      if (mode === 'payoutsOffline' && provider === 'paypal')
        return failure('SERVICE_UNAVAILABLE', 503);
      if (mode === 'payoutsLoading') await new Promise((resolve) => setTimeout(resolve, 5000));
      const handoff = preview.payoutHandoffs[provider];
      if (handoff && Date.now() - handoff.at > 6_000) {
        delete preview.payoutHandoffs[provider];
        preview.payouts[provider] =
          handoff.flow === 'stripe' ? ['restricted', 5, 'PL'] : ['ready', 5, 'PL'];
      }
      if (method === 'POST' && (action === 'onboarding' || action === 'oauth/start')) {
        const origin = 'http://' + String(request.headers.host);
        const flow = action === 'oauth/start' ? 'stripeExisting' : provider;
        preview.payoutHandoffs[provider] = { flow, at: Date.now() };
        if (flow === 'stripeExisting') {
          preview.payouts.stripe = ['pending', 4, null];
          return send(c.StripeExistingAccountStartResponseSchema, {
            data: {
              state: 'authorization_required',
              nextAction: {
                type: 'redirect',
                url:
                  'https://connect.stripe.com/oauth/authorize?response_type=code&client_id=ca_design_preview&scope=read_write&redirect_uri=' +
                  encodeURIComponent(origin + '/api/payment-accounts/stripe/oauth/callback'),
              },
              expiresAt: time(600_000),
            },
          });
        }
        preview.payouts[provider] =
          provider === 'stripe' ? ['restricted', 4, 'PL'] : ['pending', 4, 'PL'];
        const status = payoutStatus(provider);
        return provider === 'stripe'
          ? reply(c.StripeOnboardingResponseSchema, {
              status: { ...status, onboardingRequired: true },
              url: 'https://connect.stripe.com/setup/e/acct_design_preview',
              expiresAt: time(300_000),
            })
          : reply(c.PayPalOnboardingResponseSchema, {
              status,
              url: 'https://www.sandbox.paypal.com/bizsignup/partner/entry?design=preview',
            });
      }
      if (method === 'POST' && action === 'refresh') {
        if (mode === 'payoutsExpired') return failure('RATE_LIMITED', 429);
        // A live check confirms an account whose last check lapsed; unfinished setup stays as it is.
        if (mode.startsWith('payouts') && preview.payouts[provider]?.[0] === 'unavailable')
          preview.payouts[provider] = ['ready', 3, 'PL'];
      }
      if (mode.startsWith('payouts') && (method === 'DELETE' || action === 'reconcile')) {
        preview.payouts[provider] = ['revoked', 3, null];
        if (provider === 'stripe') return empty();
      }
      const details = method === 'GET' && !action && url.searchParams.get('details') === '1';
      return reply(payoutSchemas[provider], payoutStatus(provider, details));
    }

    const roundPath = '/api/rounds/' + ids.round;
    // The started preview round, until its window ends; then the usual closed fixture.
    const liveRound = () => {
      const started = preview.startedRound;
      if (!started) return null;
      const now = Date.now();
      const closesAt = started.at + PREVIEW_PREPARE_MS + started.duration * 1000;
      // After the window: 8 s of ranking, then the ranked result.
      if (now >= closesAt + 8000) {
        preview.startedRound = null;
        preview.activeRound = 'closed';
        return null;
      }
      if (now >= closesAt) {
        const ranking = round('closed', started.duration);
        return {
          ...ranking,
          data: {
            ...ranking.data,
            analysis: { ...ranking.data.analysis, state: 'running', resultVersion: null },
          },
        };
      }
      return timedRound(started.at, started.duration, now, started);
    };
    if (['/api/rounds/current', '/api/rounds/start-result'].includes(path) && method === 'GET')
      return reply(
        c.RoundRecoveryResponseSchema,
        // Only a live round blocks / resumes Collection. Closed rounds are reviewable elsewhere.
        preview.activeRound === 'collecting' ? { roundId: ids.round } : null,
      );
    if (path === '/api/rounds' && method === 'POST') {
      const input = c.StartRoundInputSchema.parse(await readBody(request));
      preview.activeRound = 'collecting';
      preview.startedRound = {
        at: Date.now(),
        duration: input.collectionDurationSeconds,
        pin: input.announcementPinMode === 'replace_existing',
        context: input.streamerContext ?? null,
      };
      return send(c.RoundResponseSchema, liveRound()!, 202);
    }
    if (path === roundPath && method === 'GET')
      return send(c.RoundResponseSchema, liveRound() ?? round(preview.activeRound ?? 'closed'));
    if (path === roundPath + '/collection/stop' && method === 'POST') {
      c.StopRoundInputSchema.parse(await readBody(request));
      const started = preview.startedRound;
      preview.startedRound = null;
      if (started && Date.now() < started.at + PREVIEW_PREPARE_MS) {
        preview.activeRound = null;
        return send(c.RoundResponseSchema, roundFixture('failed', Date.now()), 202);
      }
      preview.activeRound = 'closed';
      return send(c.RoundResponseSchema, round(preview.activeRound, 60, true), 202);
    }
    if (path === roundPath + '/analysis/events' && method === 'GET')
      return stream(
        response,
        analysisEvents(preview.activeRound === 'collecting')
          .map((event) => wire(c.AnalysisLiveEventSchema.parse(event)))
          .join(''),
      );
    if (path === roundPath + '/chat' && method === 'GET')
      return send(c.CollectionChatResponseSchema, {
        data: { roundId: ids.round, selection: null, notices: [] },
      });
    if (path === roundPath + '/suggestions' && method === 'GET')
      return reply(c.SuggestionPageResponseSchema, preview.ideas);
    // One sample "needs your call" idea for the uncertain-review design.
    if (path === roundPath + '/uncertain-ideas' && method === 'GET')
      return reply(c.UncertainIdeaPageResponseSchema, {
        roundId: reviewIds.round,
        resultVersion: reviewIds.result,
        items: [
          {
            id: reviewIds.result + '.g11',
            version: 1,
            roundId: reviewIds.round,
            resultVersion: reviewIds.result,
            analysisRunId: reviewIds.run,
            snapshotVersion: 3,
            text: 'Draw the next scene with your eyes closed',
            supporterCount: 4,
            reasonCode: 'policy_review_required',
            reasonLabel: 'Might break platform rules. Your call',
            state: 'pending',
            selectedChallengeId: null,
          },
        ],
      });
    if (path === '/api/rounds/acceptance-policy' && method === 'GET')
      return reply(c.ChallengeAcceptancePolicyResponseSchema, {
        policy: acceptancePolicyFixture(),
      });
    const ideaMatch =
      path.startsWith(roundPath + '/suggestions/') &&
      preview.ideas.items.find((item) =>
        path.startsWith(roundPath + '/suggestions/' + item.id + '/'),
      );
    if (ideaMatch && path.endsWith('/disposition') && method === 'PATCH') {
      const input = c.SuggestionDispositionInputSchema.parse(await readBody(request));
      Object.assign(ideaMatch, {
        pinned: input.pinned,
        dismissed: input.dismissed,
        version: ideaMatch.version + 1,
      });
      return reply(c.SuggestionResponseSchema, ideaMatch);
    }
    if (ideaMatch && path.endsWith('/accept') && method === 'POST') {
      const input = c.AcceptSuggestionInputSchema.parse(await readBody(request));
      ideaMatch.selectedChallengeId = reviewIds.challenge;
      return reply(
        c.AcceptSuggestionResponseSchema,
        {
          ...acceptedFixture(),
          suggestionId: ideaMatch.id,
          goal: input.goal,
          fundingDurationSeconds: input.fundingDurationSeconds,
          acceptedAt: time(),
          fundingDeadlineAt: time(input.fundingDurationSeconds * 1000),
        },
        201,
      );
    }

    const pastChallenge = (
      id: string,
      input: {
        text: string;
        author: string;
        amountMinor: string;
        currency?: string;
        acceptedAt: string;
        kind: 'complete' | 'funded' | 'missed';
        declarationId?: string;
      },
    ) => {
      const row = reportingChallenge();
      row.id = id;
      row.terms.text = input.text;
      row.terms.goal = { amountMinor: input.amountMinor, currency: input.currency ?? 'EUR' };
      row.authors = [{ provider: 'twitch', displayName: input.author }];
      row.acceptedAt = input.acceptedAt;
      if (input.kind === 'missed') {
        row.funding.state = 'unsuccessful';
        row.funding.confirmedGross = '250';
        row.funding.eligibleGross = '250';
        row.funding.goalReachedAt = null;
        row.funding.remainingContributions = '0';
        row.funding.checkoutAvailability = { available: false, reasonCode: 'goal_reached' };
        row.performance.state = 'awaiting_funding';
        return row;
      }
      row.funding.state = 'funded';
      row.funding.confirmedGross = input.amountMinor;
      row.funding.eligibleGross = input.amountMinor;
      // Demo: goal hit a few minutes after accept so “Reached in” is meaningful.
      row.funding.goalReachedAt = new Date(Date.parse(input.acceptedAt) + 4 * 60_000).toISOString();
      row.funding.remainingContributions = '0';
      row.funding.checkoutAvailability = { available: false, reasonCode: 'goal_reached' };
      if (input.kind === 'complete' && input.declarationId) {
        row.performance.state = 'declared_complete';
        row.performance.revision = 2;
        row.performance.declarationId = input.declarationId;
        row.performance.declaredAt = new Date(
          Date.parse(input.acceptedAt) + 12 * 60_000,
        ).toISOString();
        row.performance.streamContextStatus = 'confirmed_original_broadcast';
      } else {
        row.performance.state = 'awaiting_performance';
      }
      return row;
    };
    // Always build demo past rows so detail URLs work even if the list state is empty.
    const demoPastSeed = [
      pastChallenge('bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeee9', {
        text: 'Play a match with eyes closed challenge',
        author: 'NextLevelTV',
        amountMinor: '1000',
        acceptedAt: time(-86_400_000),
        kind: 'complete',
        declarationId: contributionIds.other,
      }),
      pastChallenge('bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeee8', {
        text: 'Speedrun the tutorial with a controller upside down',
        author: 'pixelotter',
        amountMinor: '2500',
        acceptedAt: time(-172_800_000),
        kind: 'funded',
      }),
      pastChallenge('bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeee7', {
        text: 'Draw your chat’s worst idea in 60 seconds',
        author: 'mossandink',
        amountMinor: '1850',
        acceptedAt: time(-259_200_000),
        kind: 'complete',
        declarationId: contributionIds.payment,
      }),
      pastChallenge('bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeee6', {
        text: 'Sing the donation message on stream',
        author: 'Avery Draws',
        amountMinor: '5000',
        acceptedAt: time(-345_600_000),
        kind: 'missed',
      }),
    ];
    const extraPastTitles = [
      'Only use melee weapons for one match',
      'Let chat pick your loadout every round',
      'No HUD challenge for 10 minutes',
      'Play left-handed until first win',
      'React to three chat voice notes live',
      'Build a base using only scrap',
      'Win with randomized sensitivity',
      'Cook a snack while queueing ranked',
      'Speak only in rhymes for one game',
      'Finish a raid with chat as shot-caller',
      'Draw the boss before fighting it',
      'Trade inventory with a random teammate',
      'Hardcore mode until first death',
      'Narrate the match like a documentary',
    ] as const;
    const extraPastAuthors = [
      'pixelotter',
      'mossandink',
      'NextLevelTV',
      'Avery Draws',
      'chatlord',
      'miraplays',
    ] as const;
    const extraPastKinds = ['complete', 'funded', 'missed'] as const;
    const demoPastExtras = showsHistoryExamples(mode)
      ? extraPastTitles.map((text, index) =>
          pastChallenge(
            `bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeee${String(index + 10).padStart(2, '0')}`,
            {
              text,
              author: extraPastAuthors[index % extraPastAuthors.length],
              amountMinor: String(800 + index * 175),
              acceptedAt: time(-(432_000_000 + index * 86_400_000)),
              kind: extraPastKinds[index % extraPastKinds.length],
              ...(extraPastKinds[index % extraPastKinds.length] === 'complete'
                ? { declarationId: contributionIds.other }
                : {}),
            },
          ),
        )
      : [];
    const demoPastChallenges = [...demoPastSeed, ...demoPastExtras];
    const historyItems = showsHistoryExamples(mode) ? demoPastChallenges : [];
    const history = demoPastChallenges[0];
    const challenge = challengeFixture();
    challenge.data.terms.text = titles[0]!;
    const accepted = preview.ideas.items.some((item) => item.selectedChallengeId);
    if (path === '/api/challenges' && method === 'GET')
      return reply(
        c.ChallengePageResponseSchema,
        page([
          ...preview.completedChallenges,
          ...historyItems,
          ...(accepted ? [challenge.data] : []),
        ]),
      );
    const pastMatch = demoPastChallenges.find((item) => path === '/api/challenges/' + item.id);
    if (pastMatch && method === 'GET') return reply(c.ChallengeResponseSchema, pastMatch);
    const queued = reportingChallenge();
    queued.id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee1';
    queued.acceptedAt = new Date().toISOString();
    queued.terms.text = 'Play a match with eyes closed challenge';
    queued.authors = [{ provider: 'twitch', displayName: 'NextLevelTV' }];
    queued.funding.state = 'pending';
    queued.performance.state = 'awaiting_funding';
    const queuedTwo = reportingChallenge();
    queuedTwo.id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee2';
    queuedTwo.acceptedAt = new Date().toISOString();
    queuedTwo.terms.text = 'Speedrun the tutorial with a controller upside down';
    queuedTwo.authors = [{ provider: 'twitch', displayName: 'pixelotter' }];
    queuedTwo.funding.state = 'pending';
    queuedTwo.performance.state = 'awaiting_funding';
    const queuedThree = reportingChallenge();
    queuedThree.id = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeee3';
    queuedThree.acceptedAt = new Date().toISOString();
    queuedThree.terms.text = 'Draw your chat’s worst idea in 60 seconds';
    queuedThree.authors = [{ provider: 'twitch', displayName: 'mossandink' }];
    queuedThree.funding.state = 'pending';
    queuedThree.performance.state = 'awaiting_funding';
    if (path === '/api/challenges/current' && method === 'GET') {
      const live = preview.liveChallenge;
      return reply(
        c.ChallengePageResponseSchema,
        page(live ? [live] : accepted ? [challenge.data] : []),
      );
    }
    if (
      path === '/api/challenges/' + reportingIds.challenge + '/completion-declarations' &&
      method === 'POST'
    ) {
      const live = preview.liveChallenge;
      if (!live || live.id !== reportingIds.challenge) return failure('NOT_FOUND', 404);
      live.performance.state = 'declared_complete';
      live.performance.declaredAt = time();
      live.performance.revision = 2;
      live.performance.declarationId = contributionIds.other;
      live.performance.streamContextStatus = 'confirmed_original_broadcast';
      preview.completedChallenges = [live, ...preview.completedChallenges];
      preview.liveChallenge = null;
      const declared = declarationFixture();
      declared.data.id = contributionIds.other;
      declared.data.challengeId = live.id;
      declared.data.termsVersion = live.terms.version;
      declared.data.broadcastId = live.stream.broadcastId;
      declared.data.declaredAt = live.performance.declaredAt;
      declared.serverTime = time();
      return send(c.CompletionResponseSchema, declared);
    }
    if (path === '/api/challenges/' + reportingIds.challenge && method === 'GET') {
      const detail =
        preview.liveChallenge?.id === reportingIds.challenge
          ? preview.liveChallenge
          : (preview.completedChallenges.find((item) => item.id === reportingIds.challenge) ??
            (history ? { ...history, id: reportingIds.challenge } : null));
      if (!detail) return failure('NOT_FOUND', 404);
      // Preview: give the challenge a public payment page so its share actions show.
      const shared = {
        ...detail,
        allowedActions: ['view_public' as const],
        contributionUrl: url.origin + '/contribute/' + detail.publicId,
      };
      return reply(c.ChallengeResponseSchema, shared);
    }
    if (path === '/api/challenges/' + queued.id && method === 'GET')
      return reply(c.ChallengeResponseSchema, queued);
    if (path === '/api/challenges/' + queuedTwo.id && method === 'GET')
      return reply(c.ChallengeResponseSchema, queuedTwo);
    if (path === '/api/challenges/' + queuedThree.id && method === 'GET')
      return reply(c.ChallengeResponseSchema, queuedThree);
    if (path === '/api/challenges/' + reviewIds.challenge && method === 'GET')
      return reply(c.ChallengeResponseSchema, challenge.data);
    if (path === '/api/rounds/' + reportingIds.round + '/analytics' && method === 'GET')
      return reply(c.RoundAnalyticsResponseSchema, analyticsFixture());
    if (path === '/api/dashboard/summary' && method === 'GET') {
      const summary = dashboardFixture();
      summary.period.timeZone = url.searchParams.get('timeZone') ?? 'UTC';
      const fromDate = url.searchParams.get('fromDate');
      const throughDate = url.searchParams.get('throughDate');
      if (fromDate && throughDate) Object.assign(summary.period, { fromDate, throughDate });
      // Preview: past challenges' streams have ended; the live challenge's stream is not yet known.
      const broadcastId = url.searchParams.get('broadcastId');
      if (broadcastId) {
        const ended = preview.liveChallenge?.stream.broadcastId !== broadcastId;
        Object.assign(summary.currentStream, {
          selection: 'selected',
          broadcastId,
          provider: 'TWITCH',
          state: ended ? 'offline' : 'unavailable',
          reason: ended ? 'offline' : 'observation_unavailable',
        });
      }
      // Design preview: human-scale tip totals (minor units → exactly 2 decimals).
      summary.history.contributionsByCurrency = [
        {
          currency: 'EUR',
          paymentCount: 12,
          grossContributions: '953',
          deadlineEligibleGross: '900',
          lateGross: '50',
          timingUnclassifiedGross: '3',
          refundedGross: '0',
          reversedGross: '0',
          adjustedGross: null,
          remainingContributions: null,
          adjustmentReviewRequired: false,
          adjustmentInconsistent: false,
        },
        {
          currency: 'USD',
          paymentCount: 8,
          grossContributions: '4525',
          deadlineEligibleGross: '4300',
          lateGross: '200',
          timingUnclassifiedGross: '25',
          refundedGross: '0',
          reversedGross: '0',
          adjustedGross: null,
          remainingContributions: null,
          adjustmentReviewRequired: false,
          adjustmentInconsistent: false,
        },
      ];
      // Design preview: a believable, deterministic shape over the requested dates.
      summary.series = seriesFixture(summary.period.fromDate, summary.period.throughDate, (i) => {
        const wave = (i * 7 + 3) % 11;
        return {
          acceptedChallenges: wave % 3 === 0 ? 0 : 1 + (wave % 2),
          fundedChallenges: wave % 4 === 1 ? 1 : 0,
          completedChallenges: wave % 5 === 2 ? 1 : 0,
          contributions:
            wave % 3 === 0
              ? []
              : [
                  {
                    currency: 'EUR' as const,
                    paymentCount: 1 + (wave % 4),
                    grossContributions: String(150 + wave * 85),
                  },
                  {
                    currency: 'USD' as const,
                    paymentCount: 1 + (wave % 3),
                    grossContributions: String(300 + wave * 120),
                  },
                ],
        };
      });
      const sum = (pick: (p: (typeof summary.series.points)[number]) => number) =>
        summary.series.points.reduce((n, p) => n + pick(p), 0);
      summary.history.acceptedChallenges = sum((p) => p.acceptedChallenges);
      summary.history.historicallyFundedChallenges = sum((p) => p.fundedChallenges);
      summary.history.streamerDeclaredCompletions = sum((p) => p.completedChallenges);
      for (const row of summary.history.contributionsByCurrency) {
        const items = summary.series.points.flatMap((p) =>
          p.contributions.filter((x) => x.currency === row.currency),
        );
        row.paymentCount = items.reduce((n, x) => n + x.paymentCount, 0);
        row.grossContributions = String(
          items.reduce((n, x) => n + Number(x.grossContributions), 0),
        );
      }
      return reply(c.DashboardResponseSchema, summary);
    }

    if (path === '/api/overlay-preferences' && ['GET', 'PATCH'].includes(method)) {
      if (method === 'PATCH') {
        const input = c.OverlayPreferencesV2InputSchema.parse(await readBody(request));
        preview.preferences = {
          ...preview.preferences,
          styles: input.styles,
          streamDelaySeconds:
            input.streamDelaySeconds ??
            ('streamDelaySeconds' in preview.preferences
              ? preview.preferences.streamDelaySeconds
              : 0),
          version: preview.preferences.version + 1,
        };
      }
      return send(c.OverlayPreferencesV2ResponseSchema, {
        schemaVersion: 2,
        serverTime: time(),
        data: preview.preferences,
      });
    }
    const overlayLink = () => ({
      ...preview.overlayLink,
      displayId,
      selection: preview.selection,
      expiresAt: null,
    });
    if (path === '/api/overlay-grants/current' && method === 'GET')
      return preview.overlayLink
        ? reply(c.OverlayCurrentGrantResponseSchema, overlayLink())
        : failure('RESOURCE_NOT_FOUND', 404);
    if (path === '/api/overlay-grants' && method === 'POST') {
      const { ifMissing } = c.OverlayIssueInputSchema.parse(await readBody(request));
      if (!ifMissing || !preview.overlayLink) {
        preview.overlayLink = {
          id: randomUUID(),
          presentationUrl:
            origin + '/overlay/' + displayId + '#grant=' + randomBytes(32).toString('base64url'),
        };
      }
      preview.overlayIssued = true;
      return reply(c.OverlayGrantIssuedResponseSchema, overlayLink(), 201);
    }
    if (path === '/api/overlay-displays/current' && method === 'GET')
      return reply(
        c.CurrentOverlaySelectionResponseSchema,
        preview.overlayIssued
          ? {
              ...preview.selection,
              viewerUrl: origin + '/s/avery-draws',
            }
          : null,
      );
    const display = '/api/overlay-displays/' + displayId;
    if (path === display && method === 'GET')
      return reply(c.OverlaySelectionResponseSchema, preview.selection);
    if (path === display + '/selection' && method === 'PUT') {
      const input = c.OverlaySelectionInputSchema.parse(await readBody(request));
      preview.selection = {
        displayId,
        roundId: input.roundId,
        challengeId: input.challengeId,
        version: preview.selection.version + 1,
      };
      return reply(c.OverlaySelectionResponseSchema, preview.selection);
    }
    const overlayPath = '/api/overlays/' + displayId;
    if (path === overlayPath + '/session' && method === 'POST') {
      c.OverlayBootstrapInputSchema.parse(await readBody(request));
      return reply(c.OverlayBootstrapResponseSchema, { displayId, grantId });
    }
    if (path === overlayPath + '/snapshot' && method === 'GET')
      return send(
        c.OverlaySnapshotV2ResponseSchema,
        overlay(origin, 'funding', preview.preferences),
      );
    if (path === overlayPath + '/events' && method === 'GET') {
      const frame = overlay(origin, 'funding', preview.preferences);
      const initial = c.OverlayEventV2Schema.parse(makeEvent(frame, 'resync_required'));
      return stream(response, wireEvent(initial));
    }

    const publicPath = '/api/public/challenges/' + contributionIds.public;
    if (path === publicPath && method === 'GET')
      return reply(c.PublicChallengeResponseSchema, publicChallenge(origin, 'contribution'));
    const quoteAmount = () =>
      new URL(request.url ?? '', origin).searchParams.get('amountMinor') ?? '1000';
    if (path === publicPath + '/stripe-embedded/quote' && method === 'GET') {
      quoteAmount();
      return send(c.StripeEmbeddedQuoteResponseSchema, {
        publishableKey: 'pk_test_designembedded01',
        connectedAccountId: 'acct_design_embedded',
        agreementId: contributionIds.other,
        currency: 'EUR',
        feeMinor: '70',
      });
    }
    if (path === publicPath + '/paypal-quick/quote' && method === 'GET') {
      quoteAmount();
      return send(c.PayPalQuickQuoteResponseSchema, {
        clientId: 'design_paypal_client',
        merchantId: 'SELLER0000001',
        attributionId: 'Design_BN',
        agreementId: contributionIds.other,
        currency: 'EUR',
        feeMinor: '70',
      });
    }
    if (path === publicPath + '/stripe-embedded/sessions' && method === 'POST') {
      const input = c.StripeEmbeddedSessionInputSchema.parse(await readBody(request));
      preview.embeddedPaid = false;
      const started = receipt(contributionIds.checkout, {
        amountMinor: input.amountMinor,
        paymentProvider: 'stripe',
      });
      started.darveFee = { ...started.darveFee, amountMinor: input.feeMinor };
      started.termsVersion = input.termsVersion;
      started.nextAction = null;
      preview.startedReceipt = c.CheckoutResponseSchema.parse(envelope(started)).data;
      return send(
        c.StripeEmbeddedSessionResponseSchema,
        {
          checkoutId: contributionIds.checkout,
          mount: {
            connectedAccountId: 'acct_design_embedded',
            clientSecret: 'cs_test_design_embedded_secret',
          },
        },
        201,
      );
    }
    if (path === publicPath + '/paypal-quick/orders' && method === 'POST') {
      c.PayPalQuickOrderInputSchema.parse(await readBody(request));
      return send(c.PayPalQuickOrderResponseSchema, { orderId: 'DESIGNPAYPALORDER01' }, 201);
    }
    if (path === '/api/paypal-quick/orders/DESIGNPAYPALORDER01/complete' && method === 'POST') {
      preview.startedReceipt = c.CheckoutResponseSchema.parse(
        envelope(
          receipt(contributionIds.payment, {
            amountMinor: '1000',
            paymentProvider: 'paypal',
          }),
        ),
      ).data;
      return reply(c.CheckoutResponseSchema, preview.startedReceipt);
    }
    if (path === '/api/stripe-embedded/checkouts/' + contributionIds.checkout && method === 'GET') {
      const value = preview.startedReceipt
        ? structuredClone(preview.startedReceipt)
        : receipt(contributionIds.checkout, {
            amountMinor: '1000',
            paymentProvider: 'stripe',
          });
      if (preview.embeddedPaid) {
        value.state = 'succeeded';
        value.nextAction = null;
        value.payments = [
          {
            id: contributionIds.payment,
            amountMinor: value.amount.amountMinor ?? '1000',
            paidAt: time(-5_000),
            eligibilityReferenceAt: time(-5_000),
            eligibilityTimeBasis: 'stripe_success_event',
            eligibility: 'eligible',
          },
        ];
      }
      return reply(c.CheckoutResponseSchema, value);
    }
    if (path === publicPath + '/checkouts' && method === 'POST') {
      const input = c.CheckoutInputSchema.parse(await readBody(request));
      preview.startedReceipt = c.CheckoutResponseSchema.parse(
        envelope(receipt(contributionIds.checkout, input)),
      ).data;
      return reply(c.CheckoutResponseSchema, preview.startedReceipt, 201);
    }
    for (const checkout of [contributionIds.checkout, contributionIds.payment]) {
      if (
        (path === '/api/checkouts/' + checkout && method === 'GET') ||
        (path === '/api/checkouts/' + checkout + '/resume' && method === 'POST')
      )
        return reply(
          c.CheckoutResponseSchema,
          checkout === contributionIds.checkout && preview.startedReceipt
            ? preview.startedReceipt
            : receipt(checkout),
        );
    }

    if (path === '/api/coins/account' && method === 'GET')
      return reply(c.coinEnvelope(c.CoinCreatorAccountDataSchema), {
        balance: '180',
        spendableBalance: '180',
        revision: 2,
        state: 'synchronized',
        redemptionAllowed: true,
      });
    if (path === '/api/coins/missions' && method === 'GET')
      return reply(c.coinEnvelope(c.CoinMissionsDataSchema), {
        progress: 11,
        progressCap: 1000,
        missions: c.CoinMissionSchema.options.map((id, index) => {
          const completed = index < 2 || id === 'suggestions.10';
          return {
            id,
            completed,
            earned: completed
              ? id === 'suggestions.10'
                ? '40'
                : index === 0
                  ? '60'
                  : '120'
              : null,
            completedAt: completed ? time(-86_400_000) : null,
            currentReward: ['60', '120', '20', '40', '100', '500'][index],
          };
        }),
      });
    if (path === '/api/coins/ledger' && method === 'GET')
      return reply(
        c.coinPage(c.CoinLedgerItemSchema),
        page(
          [2, 1].map((revision) => ({
            id: '0000000' + revision + '-1234-4234-8234-112233445566',
            revision,
            delta: revision === 2 ? '120' : '60',
            balance: revision === 2 ? '180' : '60',
            kind: 'mission',
            createdAt: time(-revision * 30_000),
          })),
        ),
      );
    if (['/api/templates', '/api/template-entitlements'].includes(path) && method === 'GET') {
      const catalogue = previewTemplates.map((entry) => {
        const owned = entry.id === compact.id || entry.id.startsWith('compact_');
        return {
          id: entry.id,
          displayName: entry.name,
          assetVersion: entry.version,
          palette: null,
          priceRevision: 1,
          amount: owned ? '0' : '120',
          available: true,
          owned,
          ownershipState: owned ? ('owned' as const) : ('not_owned' as const),
        };
      });
      return reply(c.coinEnvelope(c.CoinCatalogueDataSchema), {
        templates: path.endsWith('/templates') ? catalogue : catalogue.filter(({ owned }) => owned),
      });
    }
    if (path === '/api/template-preferences' && method === 'GET')
      return reply(c.coinEnvelope(c.TemplateSelectionSchema), preview.preferences.template);
    if (path === '/api/template-preferences' && method === 'POST') {
      const input = c.TemplateSelectionInputSchema.parse(await readBody(request));
      const entry = previewTemplates.find(({ id }) => id === input.templateId);
      if (!entry) return failure('unsupported', 400);
      if (!('template' in preview.preferences)) return failure('unsupported', 400);
      const next = {
        revision: preview.preferences.template.revision + 1,
        templateId: entry.id,
        assetVersion: entry.version,
        available: true,
        renderer: { key: entry.key, hash: entry.hash },
      };
      preview.preferences = {
        ...preview.preferences,
        template: next,
        version: preview.preferences.version + 1,
      };
      return reply(c.coinEnvelope(c.TemplateSelectionSchema), next);
    }

    if (path === '/api/support/context-options' && method === 'GET') {
      const kind = (url.searchParams.get('kind') ?? 'challenge') as
        'challenge' | 'round' | 'broadcast';
      const names = {
        challenge: [
          'Draw a capybara running a coffee shop',
          'Design a postcard from a fictional city',
        ],
        round: ['Friday stream ideas', 'Weekend sketch collection'],
        broadcast: ['Friday art stream', 'Sunday chill stream'],
      }[kind];
      return reply(c.SupportContextOptionsResponseSchema, {
        items: names.map((label, index) => ({
          kind,
          id: '7b1d6f3a-0c2e-4f5a-9d8b-' + String(index + 1).padStart(12, '0'),
          label,
          occurredAt: new Date(Date.now() - (index + 1) * 86_400_000).toISOString(),
        })),
        nextOffset: null,
      });
    }
    if (path === '/api/support/summary' && method === 'GET')
      return reply(c.SupportSummaryResponseSchema, {
        needsReply: 1,
        active: 2,
        resolved: 3,
        unreadTickets: 1,
      });
    if (path === '/api/support/tickets' && method === 'GET')
      return reply(c.SupportTicketPageResponseSchema, page([supportTicket]));
    const ticketPath = '/api/support/tickets/' + supportTicket.id;
    if (path === ticketPath && method === 'GET')
      return reply(c.SupportTicketResponseSchema, supportTicket);
    if (path === ticketPath + '/events' && method === 'GET') return stream(response, '');
    if (path === ticketPath + '/messages' && method === 'GET')
      return reply(
        c.SupportMessagePageResponseSchema,
        page([
          {
            ...support.message(1),
            body: 'How can I change the corner where my challenge appears?',
          },
          {
            ...support.message(2),
            body: 'Open OBS settings and pick a position under Display appearance. You can preview it before going live.',
          },
        ]),
      );
    if (path === ticketPath + '/read' && method === 'POST') {
      supportTicket.unread = 0;
      supportTicket.readSequence = 2;
      return reply(c.SupportMutationResponseSchema, {
        ticketId: supportTicket.id,
        sequence: 2,
      });
    }
    return failure('NOT_FOUND', 404);
  }

  return {
    name: 'darve-design-preview',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        void handle(request, response, next).catch((error: unknown) => {
          const issues =
            error instanceof Error && 'issues' in error && Array.isArray(error.issues)
              ? error.issues
                  .map((issue: { path: PropertyKey[] }) => issue.path.join('.'))
                  .join(', ')
              : 'request handling';
          server.config.logger.error('Design fixture failed validation (' + issues + ').');
          if (!response.headersSent) response.writeHead(500);
          response.end();
        });
      });
    },
    transformIndexHtml(_html, context) {
      if (!['index.html', 'overlay.html'].includes(basename(context.filename))) return [];
      return [
        {
          tag: 'script',
          attrs: { type: 'module', src: '/tools/design/switcher.ts' },
          injectTo: 'body',
        },
      ];
    },
  };
}
