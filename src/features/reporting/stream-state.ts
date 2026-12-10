import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import {
  canDeclare,
  createReportingClient,
  defaultReportingZone,
  type ChallengeDto,
} from '@/services/reporting/index';

/**
 * Whether the stream a challenge must be completed on has ended.
 *
 * The server accepts a completion only while that exact stream is live. It reports a stream as
 * "offline" once Darve has recorded its end, so only then is it certain the button can never work.
 * Anything else ("live", or "unavailable" when Darve hasn't looked recently) keeps the button:
 * the server checks the stream again when it is pressed.
 */
export function useStreamEnded(
  session: CreatorSession,
  scope: CreatorSnapshot['scope'],
  challenge: ChallengeDto | undefined,
) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const broadcastId = challenge
    ? (challenge.performanceAuthority?.broadcastId ?? challenge.stream.broadcastId)
    : null;
  const input = useMemo(
    () => (broadcastId ? { timeZone: defaultReportingZone(), broadcastId } : null),
    [broadcastId],
  );
  const query = useQuery({
    queryKey: scope.key(['dashboard', 'stream-state', broadcastId]),
    queryFn: ({ signal }) => client.summary(input!, signal),
    enabled: Boolean(input && challenge && canDeclare(challenge)),
    retry: false,
    staleTime: 30_000,
  });
  return query.data?.data.currentStream.state === 'offline';
}
