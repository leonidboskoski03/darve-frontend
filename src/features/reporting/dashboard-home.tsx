import { type ReactNode } from 'react';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ChallengesBoard, type ChallengesView } from './challenges-board';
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

  return (
    <div className="dashboard-home">
      <div className="dashboard-home__tools">
        {collection}
        {obs}
      </div>

      <div className="dashboard-home__challenges">
        <ChallengesBoard
          session={session}
          snapshot={{ scope } as CreatorSnapshot}
          view={view}
          origin="dashboard"
          onView={(next) => onChallengesView?.(next)}
          {...(collected ? { collected } : {})}
        />
      </div>
    </div>
  );
}
