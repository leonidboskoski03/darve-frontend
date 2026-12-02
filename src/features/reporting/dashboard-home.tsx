import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ChallengesBoard, type ChallengesView } from './challenges-board';
import { CurrentChallenge } from './current-challenge';
import { MobileRemoteTip } from './mobile-tip';
import { useCurrentChallenge } from './use-current-challenge';
import { useWakeLock } from './use-wake-lock';
import './reporting.css';

export function DashboardHome({
  session,
  scope,
  collection,
  obs,
  challengesView,
  onChallengesView,
  collected,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  collection: ReactNode;
  obs: ReactNode;
  /** Unused on dashboard — receiving badges stay off this page. */
  receiving?: ReactNode;
  challengesView?: string | null;
  onChallengesView?: (next: ChallengesView) => void;
  /** Kept for route compatibility; setup lives in Account menu. */
  connections?: ReactNode;
  /** Intentionally unused — Activity stays off the dashboard. */
  activity?: ReactNode;
  /** Composed in routes/ from suggestion-review. */
  collected?: (onCount: (count: number | null) => void) => ReactNode;
}) {
  const view: ChallengesView = challengesView === 'past' ? 'past' : 'collected';
  const snapshot = { scope } as CreatorSnapshot;
  const { challenge } = useCurrentChallenge(session, scope);
  const challengeBlocksStart = Boolean(challenge);
  const collectionNode = isValidElement(collection)
    ? cloneElement(collection as ReactElement<{ challengeBlocksStart?: boolean }>, {
        challengeBlocksStart,
      })
    : collection;

  useWakeLock(challengeBlocksStart);

  return (
    <div className={'dashboard-home' + (challengeBlocksStart ? ' has-active-challenge' : '')}>
      <MobileRemoteTip />
      <CurrentChallenge session={session} snapshot={snapshot} />
      {challengeBlocksStart ? (
        <p className="dashboard-home__unlock-note">
          New collections unlock when this challenge ends.
        </p>
      ) : null}

      <div className="dashboard-home__tools">
        {challengeBlocksStart ? null : collectionNode}
        {obs}
      </div>

      <div className="dashboard-home__challenges">
        <ChallengesBoard
          session={session}
          snapshot={snapshot}
          view={view}
          origin="dashboard"
          onView={(next) => onChallengesView?.(next)}
          {...(collected ? { collected } : {})}
        />
      </div>
    </div>
  );
}
