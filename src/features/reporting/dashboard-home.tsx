import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ChallengeDonors } from './challenge-donors';
import { DESIGN_DEMO_DONORS_FUNDED, DESIGN_DEMO_DONORS_PENDING } from './challenge-donors-demo';
import { ChallengesBoard, type ChallengesView } from './challenges-board';
import { CurrentChallenge } from './current-challenge';
import { MobileRemoteTip } from './mobile-tip';
import { useCurrentChallenge } from './use-current-challenge';
import { useWakeLock } from './use-wake-lock';
import './reporting.css';

/** Set true only by vite.design.config — never read import.meta.env here. */
declare const __DARVE_DESIGN_PREVIEW__: boolean | undefined;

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
  const snapshot = { scope } as CreatorSnapshot;
  const { challenge } = useCurrentChallenge(session, scope);
  const challengeBlocksStart = Boolean(challenge);
  const goalReached = challenge?.funding.state === 'funded';
  // Idle dashboard: collected ideas (or past via URL). Live challenge: donors panel.
  const view: ChallengesView = challengesView === 'past' ? 'past' : 'collected';
  const collectionNode = isValidElement(collection)
    ? cloneElement(collection as ReactElement<{ challengeBlocksStart?: boolean }>, {
        challengeBlocksStart,
      })
    : collection;

  useWakeLock(challengeBlocksStart);

  // Design-only donor examples until Leonid ships challenge-donor reads.
  // Tip amounts match Raised so far; all tips share the streamer’s linked platform.
  const designPreview =
    typeof __DARVE_DESIGN_PREVIEW__ !== 'undefined' && __DARVE_DESIGN_PREVIEW__ === true;
  const donors =
    designPreview && challengeBlocksStart
      ? goalReached
        ? DESIGN_DEMO_DONORS_FUNDED
        : DESIGN_DEMO_DONORS_PENDING
      : [];

  return (
    <div className={'dashboard-home' + (challengeBlocksStart ? ' has-active-challenge' : '')}>
      <MobileRemoteTip />
      <CurrentChallenge session={session} snapshot={snapshot} />
      {challengeBlocksStart ? (
        <p className="dashboard-home__unlock-note">
          New collections unlock when this challenge ends.
        </p>
      ) : null}

      {challengeBlocksStart ? null : (
        <div className="dashboard-home__tools">
          {collectionNode}
          {obs}
        </div>
      )}

      <div className="dashboard-home__challenges">
        {challengeBlocksStart ? (
          <ChallengeDonors
            key={goalReached ? 'funded' : 'pending'}
            donors={donors}
            goalReached={goalReached}
          />
        ) : (
          <ChallengesBoard
            session={session}
            snapshot={snapshot}
            view={view}
            origin="dashboard"
            onView={(next) => onChallengesView?.(next)}
            {...(collected ? { collected } : {})}
          />
        )}
      </div>
    </div>
  );
}
