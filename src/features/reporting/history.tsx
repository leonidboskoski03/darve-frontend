import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ChallengesBoard } from './challenges-board';
import './reporting.css';

/** @deprecated status filter kept for route query compatibility */
export type HistoryFilter = 'all' | 'funding' | 'funded' | 'declared' | 'unsuccessful';

/** Past challenges only. Collected ideas live on Collection. */
export function History({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  /** Kept for older route callers */
  view?: string | null;
  onView?: (next: 'collected' | 'past') => void;
  current?: boolean;
  filter?: HistoryFilter;
  onFilters?: (current: boolean, filter: HistoryFilter) => void;
}) {
  return (
    <div className="history-page">
      <ChallengesBoard
        session={session}
        snapshot={snapshot}
        view="past"
        origin="challenges"
        onView={() => undefined}
        pastOnly
      />
    </div>
  );
}
