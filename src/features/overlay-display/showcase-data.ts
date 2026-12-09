import { registeredTemplates } from '@/entities/overlay-template/index';
import { OverlaySnapshotV2ResponseSchema } from '@/services/contracts/index';
import type { OverlayReader } from '@/services/overlay/index';

/*
 * Template showcase with invented data only. It feeds contract-valid frames to
 * the real OBS display, so every template renders exactly as it would on stream.
 */
export type ShowcaseScene = 'collecting' | 'funding' | 'funded' | 'complete';
export const showcaseScenes: ShowcaseScene[] = ['collecting', 'funding', 'funded', 'complete'];
const ids = {
  display: '11223344-1234-4234-8234-112233445566',
  round: '22334455-1234-4234-8234-112233445566',
  challenge: '33445566-1234-4234-8234-112233445566',
  terms: '44556677-1234-4234-8234-112233445566',
  declaration: '55667788-1234-4234-8234-112233445566',
};
export type ShowcaseChallenge = { name: string; goalMinor: number };
const defaultChallenge: ShowcaseChallenge = {
  goalMinor: 2500,
  name: 'Win the next round using only the pistol while chat picks the map',
};
const contributionUrl = 'https://darve.example/contribute/showcase';

export type ShowcasePosition = 'bottom_left' | 'bottom_right' | 'top_left' | 'top_right';
export type ShowcaseLayout = { position: ShowcasePosition; marginX: number; marginY: number };
const defaultLayout: ShowcaseLayout = { position: 'bottom_left', marginX: 32, marginY: 32 };

export function showcaseFrame(
  templateId: string,
  scene: ShowcaseScene,
  eligibleMinor: number,
  version: number,
  layout: ShowcaseLayout = defaultLayout,
  { name, goalMinor }: ShowcaseChallenge = defaultChallenge,
) {
  const entry = registeredTemplates().find((value) => value.id === templateId)!;
  const now = new Date();
  const iso = (seconds: number) => new Date(now.getTime() + seconds * 1000).toISOString();
  const funded = scene === 'funded' || scene === 'complete';
  const eligible = String(funded ? goalMinor : eligibleMinor);
  const challenge =
    scene === 'collecting'
      ? null
      : {
          publicId: ids.challenge,
          creator: { displayName: 'Showcase creator' },
          acceptedAt: iso(-30),
          contentAvailability: 'available',
          terms: {
            version: ids.terms,
            text: name,
            goal: { amountMinor: String(goalMinor), currency: 'EUR' },
            fundingDurationSeconds: 600,
            fundingClosesAt: iso(540),
            performanceRule: 'current_stream',
            policyVersion: 'showcase',
          },
          authors: [
            { provider: 'twitch', displayName: 'pixel_rider' },
            { provider: 'twitch', displayName: 'nightowl' },
          ],
          // Sample opt-in contributor names; real frames carry the server's donors.
          donors: { latest: 'mia.plays', top: 'Leo_77' },
          funding: {
            version: 3,
            revision: version,
            state: funded ? 'funded' : 'pending',
            confirmedGross: eligible,
            eligibleGross: eligible,
            lateGross: '0',
            unclassifiedGross: '0',
            surplusGross: '0',
            refundedGross: '0',
            reversedGross: '0',
            adjustedGross: '0',
            remainingContributions: eligible,
            adjustmentInconsistent: false,
            goalReachedAt: funded ? iso(-5) : null,
            pendingCheckoutCount: 0,
            reconciliationStatus: 'clear',
            reviewDueAt: iso(1140),
            financialReviewRequired: false,
            timingPolicyVersion: 'funding-v1',
            checkoutAvailability: { available: false, reasonCode: 'payments_unconfigured' },
          },
          performance:
            scene === 'complete'
              ? {
                  version: 1,
                  revision: 2,
                  state: 'declared_complete',
                  startedAt: null,
                  declarationId: ids.declaration,
                  declaredAt: iso(-1),
                  verification: 'streamer_declaration',
                  streamContextStatus: 'confirmed_original_broadcast',
                }
              : {
                  version: 1,
                  revision: 1,
                  state: funded ? 'awaiting_performance' : 'awaiting_funding',
                  startedAt: null,
                  declarationId: null,
                  declaredAt: null,
                  verification: 'streamer_declaration',
                  streamContextStatus: 'unobserved',
                },
          checkoutAvailability: { available: false, reasonCode: 'payments_unconfigured' },
          availablePaymentProviders: ['stripe', 'paypal'].map((provider) => ({
            provider,
            availability: { available: false, reasonCode: 'payments_unconfigured' },
          })),
          contributionUrl,
        };
  return OverlaySnapshotV2ResponseSchema.parse({
    schemaVersion: 2,
    serverTime: now.toISOString(),
    data: {
      id: ids.display,
      version,
      bindingVersion: 1,
      presentationState: scene === 'collecting' ? 'collecting' : 'accepted',
      roundId: ids.round,
      challengeId: challenge ? ids.challenge : null,
      collectionClosesAt: scene === 'collecting' ? iso(45) : null,
      challenge,
      qrPayload: challenge ? contributionUrl : null,
      ...(scene === 'collecting' ? { reviewState: 'collecting' } : {}),
      preferences: {
        version: 1,
        styles: { ...layout, scale: 1, opacity: 1 },
        template: {
          revision: 1,
          templateId: entry.id,
          assetVersion: entry.version,
          available: true,
          renderer: { key: entry.key, hash: entry.hash },
        },
      },
    },
  }).data;
}

/** In-memory reader with the same surface the real OBS display subscribes to. */
export function createShowcaseReader() {
  const listeners = new Set<() => void>();
  let value = { phase: 'live', error: null, snapshot: null, presentation: null } as ReturnType<
    OverlayReader['getSnapshot']
  >;
  return {
    reader: {
      getSnapshot: () => value,
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      start() {},
      dispose() {
        listeners.clear();
      },
    } as unknown as OverlayReader,
    publish(
      data: ReturnType<typeof showcaseFrame>,
      seconds: { collection: number | null; funding: number | null },
    ) {
      value = {
        phase: 'live',
        error: null,
        snapshot: data,
        presentation: {
          fresh: true,
          collectionSeconds: seconds.collection,
          fundingSeconds: seconds.funding,
          qrPayload: data.qrPayload,
        },
      };
      for (const listener of listeners) listener();
    },
  };
}

/** Seconds per scene in the looping preview: collecting, money arriving, funded, complete. */
export function showcaseMoment(tick: number, scene: ShowcaseScene | 'auto') {
  const cycle = tick % 34;
  const current: ShowcaseScene =
    scene !== 'auto'
      ? scene
      : cycle < 8
        ? 'collecting'
        : cycle < 22
          ? 'funding'
          : cycle < 28
            ? 'funded'
            : 'complete';
  const step =
    scene === 'auto' ? Math.min(Math.floor((cycle - 8) / 3.5), 3) : Math.floor(tick / 3) % 4;
  return {
    current,
    eligible: [400, 900, 1500, 2100][Math.max(step, 0)]!,
    collection:
      current === 'collecting' ? Math.max(45 - (scene === 'auto' ? cycle : tick % 45), 0) : null,
    funding: current === 'collecting' ? null : 540 - (tick % 540),
  };
}
