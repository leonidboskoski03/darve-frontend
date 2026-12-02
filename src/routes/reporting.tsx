import { useContext, useEffect } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess, ConnectionSummary } from '@/features/creator-access/index';
import { DashboardCollection } from '@/features/collection/index';
import { DashboardOverlay } from '@/features/overlay-settings/index';
import {
  DashboardHome,
  History,
  ChallengeDetail,
  RoundAnalytics,
  challengesViewFromSearch,
} from '@/features/reporting/index';
import { CollectedIdeas } from '@/features/suggestion-review/index';

function Configured() {
  const { controller, snapshot } = useCreatorSession(),
    location = useLocation(),
    { pathname } = location,
    routeState: unknown = location.state,
    navigate = useNavigate(),
    { challengeId, roundId } = useParams(),
    [search, setSearch] = useSearchParams();
  if (snapshot.phase !== 'authenticated' || snapshot.user?.termsStatus.status !== 'accepted')
    return (
      <CreatorAccess
        runtime={{ origin: controller.origin!, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  const runtime = { session: controller, snapshot };
  const previewRound = search.get('round') ?? undefined;
  if (challengeId) {
    const view = challengesViewFromSearch(search.get('view'));
    const from = search.get('from');
    const backHref =
      from === 'collection'
        ? '/collection'
        : from === 'challenges'
          ? '/challenges'
          : view === 'past'
            ? '/challenges'
            : '/collection';
    return (
      <ChallengeDetail
        key={challengeId}
        {...runtime}
        id={challengeId}
        backHref={backHref}
        backLabel={
          from === 'collection' || view === 'collected' ? 'Back to collection' : 'Back to History'
        }
        ideas={(ideasRoundId) => (
          <CollectedIdeas
            session={controller}
            snapshot={snapshot}
            roundId={ideasRoundId}
            configure={false}
          />
        )}
      />
    );
  }
  if (roundId) return <RoundAnalytics key={roundId} {...runtime} roundId={roundId} />;
  if (pathname === '/challenges') {
    return <History {...runtime} />;
  }
  return (
    <DashboardHome
      session={controller}
      scope={snapshot.scope}
      collection={
        <DashboardCollection
          {...runtime}
          routeState={routeState}
          onClearRouteState={() => {
            void navigate('/dashboard', { replace: true, state: null });
          }}
          onRoundFinished={(finishedRoundId) => {
            void navigate(
              {
                pathname: '/dashboard',
                search: `?round=${encodeURIComponent(finishedRoundId)}`,
              },
              { replace: true, state: null },
            );
          }}
        />
      }
      obs={<DashboardOverlay session={controller} scope={snapshot.scope} />}
      connections={<ConnectionSummary session={controller} scope={snapshot.scope} />}
      challengesView={search.get('challenges')}
      onChallengesView={(next) => {
        const nextParams = new URLSearchParams(search);
        if (next === 'collected') nextParams.delete('challenges');
        else nextParams.set('challenges', next);
        void setSearch(nextParams);
      }}
      collected={(onCount) => (
        <CollectedIdeas
          session={controller}
          snapshot={snapshot}
          {...(previewRound ? { roundId: previewRound } : {})}
          onCount={onCount}
        />
      )}
    />
  );
}
export function Component() {
  const session = useContext(CreatorSessionContext),
    { pathname } = useLocation();
  useEffect(() => {
    document.title =
      (pathname === '/dashboard'
        ? 'Dashboard'
        : pathname.endsWith('/analytics')
          ? 'Round analytics'
          : pathname.startsWith('/challenges/')
            ? 'Challenge'
            : pathname === '/challenges'
              ? 'History'
              : 'Challenges') + ' · Darve';
  }, [pathname]);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
