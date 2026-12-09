import { describe, expect, it } from 'vitest';
import type { ChallengeDto } from '@/services/reporting/index';
import {
  challengeActions,
  challengeJourney,
  challengeTone,
  moneyParts,
  windowProgress,
} from './challenge-model';

function challengeFixture() {
  return {
    acceptedAt: '2026-12-01T10:00:00.000Z',
    terms: { fundingClosesAt: '2026-12-01T10:10:00.000Z' },
    funding: { state: 'pending', goalReachedAt: null },
    performance: { state: 'awaiting_funding', declaredAt: null },
  } as unknown as ChallengeDto;
}

describe('challenge model', () => {
  it('offers sharing only while funding is open and help everywhere', () => {
    expect(challengeActions('pending', true)).toEqual([
      'open_public',
      'copy_link',
      'copy_chat',
      'help',
    ]);
    expect(challengeActions('funded', true)).toEqual(['declare', 'open_public', 'help']);
    expect(challengeActions('complete', true)).toEqual(['open_public', 'help']);
    expect(challengeActions('missed', true)).toEqual(['help']);
    expect(challengeActions('pending', false)).toEqual(['help']);
  });

  it('builds the journey and window from real timestamps', () => {
    const challenge = challengeFixture();
    challenge.acceptedAt = '2026-12-01T10:00:00.000Z';
    challenge.terms.fundingClosesAt = '2026-12-01T10:10:00.000Z';
    delete (challenge as { fundingWindow?: unknown }).fundingWindow;
    challenge.funding.state = 'funded';
    challenge.funding.goalReachedAt = '2026-12-01T10:04:00.000Z';
    challenge.performance.state = 'awaiting_performance';
    challenge.performance.declaredAt = null;
    expect(challengeTone(challenge)).toBe('funded');
    const steps = challengeJourney(challenge, '2026-12-01T10:20:00.000Z');
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'done', 'current']);
    expect(windowProgress(challenge, '2026-12-01T10:05:00.000Z')).toEqual({
      elapsed: 50,
      goal: 40,
      original: null,
    });
  });

  it('lists only money parts that are not zero', () => {
    const challenge = challengeFixture();
    Object.assign(challenge.funding, {
      eligibleGross: '1000',
      surplusGross: '250',
      lateGross: '0',
      unclassifiedGross: '0',
      refundedGross: '100',
      reversedGross: '0',
    });
    expect(moneyParts(challenge).map((part) => [part.key, part.minor])).toEqual([
      ['eligible', 1000n],
      ['surplus', 250n],
      ['returned', 100n],
    ]);
  });
});
