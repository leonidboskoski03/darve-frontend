import { useMemo } from 'react';
import { canDeclare, createReportingClient, type ChallengeDto } from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useChallengePages } from './challenge-pages';

/** Active challenge that still blocks a new collection start. */
export function pickCurrentChallenge(items: ChallengeDto[]) {
  return (
    items.find((item) => canDeclare(item)) ??
    items.find(
      (item) =>
        item.performance.state !== 'declared_complete' &&
        (item.funding.state === 'pending' || item.funding.state === 'funded'),
    ) ??
    null
  );
}

export function useCurrentChallenge(session: CreatorSession, scope: CreatorSnapshot['scope']) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const query = useChallengePages(client, scope, true);
  const items = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  return {
    client,
    query,
    challenge: pickCurrentChallenge(items),
    serverTime: query.data?.pages[0]?.serverTime ?? new Date().toISOString(),
  };
}
