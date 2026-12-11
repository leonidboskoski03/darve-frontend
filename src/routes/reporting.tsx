import { useCallback, useContext, useEffect, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess, ConnectionReadiness } from '@/features/creator-access/index';
import { DashboardStage, type DashboardStageState } from '@/features/collection/index';
import { SuggestionReview } from '@/features/suggestion-review/index';
import { DashboardOverlay, OverlayReadiness } from '@/features/overlay-settings/index';
import { overlayPreview } from './overlay-preview';
import { ReceivingReadiness } from '@/features/payout-settings/index';
import {
  Dashboard,
  DashboardHome,
  History,
  ChallengeDetail,
  RoundAnalytics,
} from '@/features/reporting/index';
import { TitleRow } from '@/design-system/info-tip';
import { defaultReportingZone, reportingParameters } from '@/services/reporting/index';
import { oauthReturnNotice } from '@/services/identity-navigation/index';
/** The creator home: collection stage, live challenges and the detailed report in one place. */
function Home() {
  const { controller, snapshot } = useCreatorSession(),
    [search, setSearch] = useSearchParams(),
    [stage, setStage] = useState<DashboardStageState>('idle'),
    [filter, setFilter] = useState<'all' | 'recommended' | 'pinned' | 'dismissed'>('all');
  const runtime = { session: controller, snapshot };
  const round = search.get('round');
  const onRound = useCallback(
    (next: string | null, replace = false) => {
      setFilter('all');
      void setSearch(
        (previous) => {
          const params = new URLSearchParams(previous);
          if (next) params.set('round', next);
          else params.delete('round');
          return params;
        },
        { replace },
      );
    },
    [setSearch],
  );
  const notice = oauthReturnNotice(search.toString(), true);
  return (
    <>
      {notice && <p role="status">{notice}</p>}
      <DashboardHome
        name={snapshot.user?.displayName?.trim() || null}
        session={controller}
        scope={snapshot.scope}
        stageState={stage}
        stage={
          <DashboardStage
            {...runtime}
            roundId={round}
            onRound={onRound}
            onState={setStage}
            review={(roundId, onPicked) => (
              <SuggestionReview
                key={roundId}
                {...runtime}
                roundId={roundId}
                filter={filter}
                onFilter={setFilter}
                embedded
                onAccepted={() => {
                  onPicked();
                  void snapshot.scope.queryClient.invalidateQueries({
                    queryKey: snapshot.scope.key(['challenge-history']),
                  });
                }}
              />
            )}
          />
        }
        obs={
          <DashboardOverlay session={controller} scope={snapshot.scope} preview={overlayPreview} />
        }
        readinessCount={3}
        readiness={(report) => (
          <>
            <ConnectionReadiness
              session={controller}
              scope={snapshot.scope}
              onState={(state) => report('streaming', state)}
            />
            <ReceivingReadiness
              session={controller}
              onState={(state) => report('payments', state)}
            />
            <OverlayReadiness
              session={controller}
              scope={snapshot.scope}
              onState={(state) => report('overlay', state)}
            />
          </>
        )}
      />
    </>
  );
}

/** Analytics: reporting filters live in the URL so a view can be shared and reloaded. */
function AnalyticsPage() {
  const { controller, snapshot } = useCreatorSession(),
    [search, setSearch] = useSearchParams();
  const input = {
    timeZone: search.get('timeZone') ?? defaultReportingZone(),
    ...(search.has('fromDate') ? { fromDate: search.get('fromDate')! } : {}),
    ...(search.has('throughDate') ? { throughDate: search.get('throughDate')! } : {}),
    ...(search.has('broadcastId') ? { broadcastId: search.get('broadcastId')! } : {}),
  };
  return (
    <div className="dash-page">
      <header className="dash-page__head">
        <TitleRow
          topic="analytics"
          info="Your challenges and viewer contributions over a date range. Amounts are what viewers paid, not your earnings after fees."
        >
          <h1>Analytics</h1>
        </TitleRow>
        <p>Understand your challenges and community contributions.</p>
      </header>
      <Dashboard
        key={search.toString()}
        session={controller}
        snapshot={snapshot}
        input={input}
        onApply={(value) => {
          void setSearch(new URLSearchParams(reportingParameters(value)));
        }}
      />
    </div>
  );
}

function Configured() {
  const { controller, snapshot } = useCreatorSession(),
    { pathname } = useLocation(),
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
  const page = Math.max(1, Number.parseInt(search.get('page') ?? '1', 10) || 1);
  if (challengeId)
    return (
      <ChallengeDetail
        key={challengeId}
        {...runtime}
        id={challengeId}
        backHref={page > 1 ? '/challenges?page=' + page : '/challenges'}
      />
    );
  if (roundId) return <RoundAnalytics key={roundId} {...runtime} roundId={roundId} />;
  if (pathname === '/dashboard/analytics') return <AnalyticsPage />;
  if (pathname === '/challenges')
    return (
      <>
        <History
          {...runtime}
          page={page - 1}
          onPage={(next) => {
            void setSearch(next > 0 ? { page: String(next + 1) } : {});
            window.scrollTo({ top: 0 });
          }}
        />
      </>
    );
  return <Home />;
}
export function Component() {
  const session = useContext(CreatorSessionContext),
    { pathname } = useLocation();
  useEffect(() => {
    document.title =
      (pathname === '/dashboard'
        ? 'Dashboard'
        : pathname === '/dashboard/analytics'
          ? 'Analytics'
          : pathname.endsWith('/analytics')
            ? 'Round analytics'
            : 'Challenges') + ' — Darve';
  }, [pathname]);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
