import { useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { NavigationLink } from '@/design-system/navigation-link';
import { ArrowRight, Radio, Sparkles, Trophy } from 'lucide-react';
import {
  createCollectionClient,
  isCollectionVisible,
  retainNewerRound,
  type RoundRead,
} from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { reviewable } from './round-stage';
import { useOpenRound } from './use-open-round';
import './collection-return.css';

/**
 * Floating way back to the dashboard round: shown on every workspace page while a collection
 * runs or its ideas wait to be picked. Hidden while that round is already on screen.
 */
export function CollectionReturn({
  session,
  snapshot,
  shownRound,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  /** The round the dashboard shows right now, if the dashboard is the current page. */
  shownRound: string | null;
}) {
  const client = useMemo(() => createCollectionClient(session), [session]);
  const [open] = useOpenRound(snapshot.user?.id ?? null);
  // Only a round started in this browser (any tab) is followed, so other pages make no reads
  // unless the streamer has a collection to come back to.
  const roundId = open;
  const key = snapshot.scope.key(['collection-round', roundId]);
  const cache = snapshot.scope.queryClient;
  const round = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      retainNewerRound(cache.getQueryData<RoundRead>(key), await client.round(roundId!, signal)),
    enabled: !!roundId,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      isCollectionVisible() &&
      ['preparing', 'collecting', 'closed'].includes(query.state.data?.round.state ?? '') &&
      !(query.state.data && reviewable(query.state.data.round))
        ? 5000
        : false,
  }).data?.round;

  if (!roundId || !round || round.id !== roundId) return null;
  if (shownRound === roundId) return null;
  const live = round.state === 'preparing' || round.state === 'collecting';
  const ready = reviewable(round);
  const ranking = round.state === 'closed' && !ready;
  if (!live && !ready && !ranking) return null;

  const kind = live ? 'live' : ready ? 'ready' : 'ranking';
  const ideas = round.counts.admittedSubmissions;
  const [title, detail] = live
    ? round.state === 'preparing'
      ? ['Collection starting', 'Connecting Darve to your chat']
      : ['Collecting ideas', `${ideas} ${ideas === 1 ? 'idea' : 'ideas'} so far`]
    : ready
      ? ['Your ideas are ready', 'Pick a challenge for your stream']
      : ['Ranking ideas', 'Your top ideas are almost ready'];
  const Icon = live ? Radio : ready ? Trophy : Sparkles;

  // On <body>: page containers use transforms, which would pin a fixed card to them.
  return createPortal(
    <NavigationLink
      className={'collection-return collection-return--' + kind}
      to={'/dashboard?round=' + encodeURIComponent(roundId)}
    >
      <span className="collection-return__icon" aria-hidden="true">
        <Icon size={20} />
      </span>
      <span className="collection-return__text">
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      <span className="collection-return__go">
        {ready ? 'Pick now' : 'Open'}
        <ArrowRight size={15} aria-hidden="true" />
      </span>
    </NavigationLink>,
    document.body,
  );
}
