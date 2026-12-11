import { describe, expect, it } from 'vitest';
import type { ChallengeDto } from '@/services/reporting/index';
import {
  challengeActivity,
  clockText,
  fundedPercent,
  liveChallenges,
  remainingToGoal,
  streamPhase,
} from './dashboard-model';

function challenge(funding: 'pending' | 'funded' | 'unsuccessful', declared = false) {
  return {
    funding: { state: funding },
    performance: { state: declared ? 'declared_complete' : 'awaiting_performance' },
  } as unknown as ChallengeDto;
}

describe('dashboard model', () => {
  it('follows the stream loop', () => {
    expect(streamPhase('idle', [])).toBe('collect');
    expect(streamPhase('live', [challenge('funded')])).toBe('collect');
    expect(streamPhase('review', [])).toBe('pick');
    expect(streamPhase('idle', [challenge('pending')])).toBe('fund');
    expect(streamPhase('idle', [challenge('pending'), challenge('funded')])).toBe('deliver');
  });

  it('keeps only challenges still on stream', () => {
    const open = challenge('pending');
    const funded = challenge('funded');
    expect(
      liveChallenges([open, funded, challenge('unsuccessful'), challenge('funded', true)]),
    ).toEqual([open, funded]);
  });

  it('measures funding from exact minor units', () => {
    expect(fundedPercent('2850', '5000')).toBe(57);
    expect(fundedPercent('9000', '5000')).toBe(100);
    expect(fundedPercent('10', '0')).toBe(0);
    expect(remainingToGoal('2850', '5000')).toBe('2150');
    expect(remainingToGoal('9000', '5000')).toBe('0');
  });

  it('formats the funding clock', () => {
    expect(clockText(0)).toBe('Closed');
    expect(clockText(65_000)).toBe('01:05');
    expect(clockText(2 * 3_600_000 + 5 * 60_000)).toBe('2 h 05 min');
  });

  it('lists one challenge’s activity newest first', () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const items = [
      { kind: 'challenge_accepted', id: '1', challengeId: id, occurredAt: '2026-12-09T10:00:00Z' },
      {
        kind: 'goal_recognized',
        id: '2',
        challengeId: 'other',
        occurredAt: '2026-12-09T10:05:00Z',
      },
      {
        kind: 'provider_success_reference',
        id: '3',
        challengeId: id,
        occurredAt: '2026-12-09T10:03:00Z',
      },
    ] as const;
    expect(challengeActivity([...items], id).map((item) => item.id)).toEqual(['3', '1']);
  });
});

describe('recently completed challenge', () => {
  it('picks the newest declaration inside the window and ignores older ones', async () => {
    const { recentlyCompleted, streamPhase, COMPLETED_WINDOW_MS } =
      await import('./dashboard-model');
    const now = Date.parse('2026-12-10T12:00:00.000Z');
    const at = (ms: number) => new Date(now - ms).toISOString();
    const make = (id: string, declaredAt: string | null) =>
      ({
        id,
        funding: { state: 'funded' },
        performance: {
          state: declaredAt ? 'declared_complete' : 'awaiting_performance',
          declaredAt,
        },
      }) as never;
    const items = [
      make('old', at(COMPLETED_WINDOW_MS + 1000)),
      make('newer', at(60_000)),
      make('new', at(120_000)),
      make('open', null),
    ];
    const done = recentlyCompleted(items, now);
    expect((done as { id: string } | null)?.id).toBe('newer');
    expect(streamPhase('idle', [], done)).toBe('done');
    expect(streamPhase('review', [], done)).toBe('pick');
    expect(recentlyCompleted([items[0]!], now)).toBeNull();
  });
});
