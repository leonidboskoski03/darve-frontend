import type { ChallengeDto, SummaryRead } from '@/services/reporting/index';

/** Where the streamer is in the Darve loop: collect ideas → pick one → get it funded → deliver. */
export type StreamPhase = 'collect' | 'pick' | 'fund' | 'deliver' | 'done';
/** What the collection stage is showing right now (reported up by the stage). */
export type StageState = 'idle' | 'setup' | 'live' | 'review';

export const streamSteps: { id: StreamPhase; label: string; hint: string }[] = [
  { id: 'collect', label: 'Collect ideas', hint: 'Viewers send #darve ideas in chat' },
  { id: 'pick', label: 'Pick a challenge', hint: 'Accept the idea you want to do' },
  { id: 'fund', label: 'Get funded', hint: 'Viewers chip in toward the goal' },
  { id: 'deliver', label: 'Deliver', hint: 'Do it live, then mark it completed' },
];

/** The collection stage wins while a round is live or being reviewed; otherwise the newest live challenge decides. */
export function streamPhase(
  stage: StageState,
  challenges: ChallengeDto[],
  completed: ChallengeDto | null = null,
): StreamPhase {
  if (stage === 'live' || stage === 'setup') return 'collect';
  if (stage === 'review') return 'pick';
  if (challenges.some((item) => item.funding.state === 'funded')) return 'deliver';
  if (challenges.length) return 'fund';
  if (completed) return 'done';
  return 'collect';
}

/** How long a completed challenge stays as the dashboard's "just finished" stage. */
export const COMPLETED_WINDOW_MS = 12 * 3_600_000;

/** The newest challenge the streamer marked completed recently, if any. */
export function recentlyCompleted(items: ChallengeDto[], now: number) {
  return (
    items
      .filter(
        (item) => item.performance.state === 'declared_complete' && item.performance.declaredAt,
      )
      .filter((item) => now - Date.parse(item.performance.declaredAt!) < COMPLETED_WINDOW_MS)
      .sort(
        (a, b) => Date.parse(b.performance.declaredAt!) - Date.parse(a.performance.declaredAt!),
      )[0] ?? null
  );
}

/** Challenges still on stream: open funding windows plus funded ones awaiting the streamer's declaration. */
export function liveChallenges(items: ChallengeDto[]) {
  return items.filter(
    (item) =>
      item.performance.state !== 'declared_complete' &&
      (item.funding.state === 'pending' || item.funding.state === 'funded'),
  );
}

/** Whole-number percent of the goal, from exact minor-unit strings. */
export function fundedPercent(raised: string, goal: string) {
  const target = BigInt(goal);
  if (target <= 0n) return 0;
  const value = (BigInt(raised) * 100n) / target;
  return Number(value > 100n ? 100n : value < 0n ? 0n : value);
}

/** Minor units still missing to reach the goal (never negative). */
export function remainingToGoal(raised: string, goal: string) {
  const left = BigInt(goal) - BigInt(raised);
  return (left > 0n ? left : 0n).toString();
}

/** "12:05" under an hour, "2 h 05 min" above, "Closed" once passed. */
export function clockText(milliseconds: number) {
  if (milliseconds <= 0) return 'Closed';
  const total = Math.floor(milliseconds / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours} h ${String(minutes).padStart(2, '0')} min`;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

type ActivityItem = SummaryRead['data']['recentActivity']['items'][number];

export const activityText: Record<ActivityItem['kind'], string> = {
  challenge_accepted: 'Challenge accepted on stream',
  provider_success_reference: 'New contribution confirmed',
  goal_recognized: 'Goal reached',
  streamer_declared: 'Marked as completed',
};

/** Recent events for one challenge, newest first. */
export function challengeActivity(items: ActivityItem[], challengeId: string, limit = 6) {
  return items
    .filter((item) => item.challengeId === challengeId)
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, limit);
}
