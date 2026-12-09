import type { ChallengeDto } from '@/services/reporting/index';

export type ChallengeTone = 'complete' | 'funded' | 'missed' | 'pending';

export function challengeTone(challenge: ChallengeDto): ChallengeTone {
  if (challenge.performance.state === 'declared_complete') return 'complete';
  if (challenge.funding.state === 'funded') return 'funded';
  if (challenge.funding.state === 'unsuccessful') return 'missed';
  return 'pending';
}

export const toneLabel: Record<ChallengeTone, string> = {
  complete: 'Completed',
  funded: 'Funded',
  missed: 'Not funded',
  pending: 'Funding open',
};

/**
 * Which quick actions make sense in each state:
 * - funding open: share it (public page, payment link, chat message) and get help;
 * - funded, not yet done: mark it completed, view the public page, get help;
 * - completed: view the public page, get help;
 * - not funded: only help (viewers are refunded; there is nothing to share).
 */
export type ChallengeAction = 'open_public' | 'copy_link' | 'copy_chat' | 'declare' | 'help';

export function challengeActions(tone: ChallengeTone, hasPublicLink: boolean): ChallengeAction[] {
  const share: ChallengeAction[] = hasPublicLink ? ['open_public', 'copy_link', 'copy_chat'] : [];
  const view: ChallengeAction[] = hasPublicLink ? ['open_public'] : [];
  switch (tone) {
    case 'pending':
      return [...share, 'help'];
    case 'funded':
      return ['declare', ...view, 'help'];
    case 'complete':
      return [...view, 'help'];
    case 'missed':
      return ['help'];
  }
}

export type JourneyStep = {
  key: 'accepted' | 'goal' | 'closed' | 'completed';
  label: string;
  at: string | null;
  state: 'done' | 'current' | 'upcoming' | 'missed';
};

function closesAt(challenge: ChallengeDto) {
  return challenge.fundingWindow?.effectiveClosesAt ?? challenge.terms.fundingClosesAt;
}

/** Picked → goal reached → funding closed → completed on stream, with real timestamps. */
export function challengeJourney(
  challenge: ChallengeDto,
  serverTime: string,
  /** The stream it must be completed on has ended, so completion can no longer happen. */
  streamEnded = false,
): JourneyStep[] {
  const end = closesAt(challenge);
  const closed = challenge.funding.state !== 'pending' || Date.parse(end) <= Date.parse(serverTime);
  const goalAt = challenge.funding.goalReachedAt;
  const missed = challenge.funding.state === 'unsuccessful';
  const declaredAt = challenge.performance.declaredAt;
  return [
    { key: 'accepted', label: 'Picked from chat', at: challenge.acceptedAt, state: 'done' },
    {
      key: 'goal',
      label: missed ? 'Goal not reached' : 'Goal reached',
      at: goalAt,
      state: goalAt ? 'done' : missed ? 'missed' : 'current',
    },
    {
      key: 'closed',
      label: closed ? 'Funding closed' : 'Funding closes',
      at: end,
      state: closed ? 'done' : goalAt ? 'current' : 'upcoming',
    },
    {
      key: 'completed',
      label: missed
        ? 'Not performed'
        : !declaredAt && streamEnded
          ? 'Stream ended first'
          : 'Completed on stream',
      at: declaredAt,
      state: declaredAt
        ? 'done'
        : missed || streamEnded
          ? 'missed'
          : goalAt
            ? 'current'
            : 'upcoming',
    },
  ];
}

/** Share of the funding window that has passed (0–100), where the goal was reached, and any extension. */
export function windowProgress(challenge: ChallengeDto, serverTime: string) {
  const start = Date.parse(challenge.acceptedAt);
  const end = Date.parse(closesAt(challenge));
  const span = Math.max(1, end - start);
  const clamp = (value: number) => Math.min(100, Math.max(0, Math.round((value / span) * 100)));
  const goal = challenge.funding.goalReachedAt;
  const window = challenge.fundingWindow;
  return {
    elapsed: clamp(Date.parse(serverTime) - start),
    goal: goal ? clamp(Date.parse(goal) - start) : null,
    /** Where the window would have ended without an extension. */
    original:
      window && window.originalClosesAt !== window.effectiveClosesAt
        ? clamp(Date.parse(window.originalClosesAt) - start)
        : null,
  };
}

export type MoneyPart = { key: string; label: string; minor: bigint; hint: string };

/** Where the money ended up, from the challenge's own funding totals (minor units). */
export function moneyParts(challenge: ChallengeDto): MoneyPart[] {
  const f = challenge.funding;
  const parts: MoneyPart[] = [
    {
      key: 'eligible',
      label: 'Counted to goal',
      minor: BigInt(f.eligibleGross),
      hint: 'Payments that count towards the goal.',
    },
    {
      key: 'surplus',
      label: 'Over the goal',
      minor: BigInt(f.surplusGross),
      hint: 'Paid after the goal was already reached.',
    },
    {
      key: 'late',
      label: 'Arrived late',
      minor: BigInt(f.lateGross),
      hint: 'Paid after funding closed.',
    },
    {
      key: 'checking',
      label: 'Being checked',
      minor: BigInt(f.unclassifiedGross),
      hint: 'Payments Darve is still verifying.',
    },
    {
      key: 'returned',
      label: 'Refunded',
      minor: BigInt(f.refundedGross) + BigInt(f.reversedGross),
      hint: 'Returned to viewers or reversed by their bank.',
    },
  ];
  return parts.filter((part) => part.minor > 0n);
}
