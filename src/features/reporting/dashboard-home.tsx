import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  ChevronRight,
  CircleCheck,
  Coins,
  Flag,
  Headset,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { NavigationLink } from '@/design-system/navigation-link';
import type { ReadyState } from '@/design-system/ready-row';
import { defaultReportingZone, type ChallengeDto } from '@/services/reporting/index';
import { timeAgo } from '@/shared/creator-time/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createReportingClient, moneyText } from '@/services/reporting/index';
import { ColumnChart } from './analytics-charts';
import { compactMoney, moneyColumns } from './analytics-series';
import { useChallengePages } from './challenge-pages';
import { LiveChallenges } from './live-challenges';
import { CompletedChallenge } from './completed-challenge';
import {
  hiddenCompletedChallenge,
  hideCompletedChallenge,
} from '@/services/dashboard-notice/index';
import {
  activityText,
  recentlyCompleted,
  liveChallenges,
  streamPhase,
  type StageState,
  type StreamPhase,
} from './dashboard-model';
import './reporting.css';
import './analytics-overview.css';
import './dashboard-home.css';

const intro: Record<StreamPhase, string> = {
  collect: 'Start a collection and let chat pitch your next challenge.',
  pick: 'Your viewers sent ideas. Pick the one you want to do on stream.',
  fund: 'Your challenge is live. Share the payment link and watch the goal fill up.',
  deliver: 'Goal reached. Do the challenge on stream, then mark it completed.',
  done: 'Challenge completed. Start the next collection whenever you are ready.',
};

const activityIcons: Record<keyof typeof activityText, LucideIcon> = {
  challenge_accepted: Flag,
  provider_success_reference: Coins,
  goal_recognized: Trophy,
  streamer_declared: CircleCheck,
};

/** The home's one summary request (default reporting period), shared by activity and snapshot. */
function useHomeSummary(
  client: ReturnType<typeof createReportingClient>,
  scope: CreatorSnapshot['scope'],
) {
  const input = useMemo(() => ({ timeZone: defaultReportingZone() }), []);
  return useQuery({
    queryKey: scope.key(['dashboard', 'home-activity', input]),
    queryFn: ({ signal }) => client.summary(input, signal),
    retry: false,
  });
}

/** Totals and contributions per day for the default period, with a way into Analytics. */
function Snapshot({
  client,
  scope,
}: {
  client: ReturnType<typeof createReportingClient>;
  scope: CreatorSnapshot['scope'];
}) {
  const query = useHomeSummary(client, scope);
  const value = !query.isError ? query.data?.data : undefined;
  const days = value
    ? Math.round(
        (Date.parse(value.period.throughDate) - Date.parse(value.period.fromDate)) / 86_400_000,
      ) + 1
    : 30;
  const row = value?.history.contributionsByCurrency[0];
  const currency = row?.currency ?? 'EUR';
  const stats = value
    ? [
        {
          label: 'Contributions',
          value: value.history.contributionsByCurrency.length
            ? value.history.contributionsByCurrency.map((item) => (
                <span key={item.currency}>{moneyText(item.grossContributions, item.currency)}</span>
              ))
            : '0',
        },
        { label: 'Accepted', value: value.history.acceptedChallenges.toLocaleString('en') },
        { label: 'Funded', value: value.history.historicallyFundedChallenges.toLocaleString('en') },
        {
          label: 'Completed',
          value: value.history.streamerDeclaredCompletions.toLocaleString('en'),
        },
      ]
    : [];
  return (
    <section className="dash-card dash-snapshot" aria-labelledby="dash-snapshot-title">
      <header className="dash-card__head">
        <h2 id="dash-snapshot-title">Last {days} days</h2>
        <NavigationLink to="/dashboard/analytics" className="dash-card__more">
          Open analytics
          <ChevronRight size={14} aria-hidden="true" />
        </NavigationLink>
      </header>
      {query.isPending ? (
        <p className="dash-card__empty">Loading your numbers…</p>
      ) : !value ? (
        <p className="dash-card__empty">Your numbers couldn’t be loaded right now.</p>
      ) : (
        <>
          <dl className="dash-snapshot__stats">
            {stats.map((item) => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd>{item.value}</dd>
              </div>
            ))}
          </dl>
          <div className="dash-snapshot__chart">
            <p className="dash-snapshot__caption">
              Contributions per {value.series.bucket}, {currency}
            </p>
            <ColumnChart
              points={moneyColumns(value.series, currency)}
              tickLabel={(tick) => compactMoney(tick, currency)}
              caption={`Contributions per ${value.series.bucket} in ${currency}, last ${days} days`}
              valueHeader={`Contributions (${currency})`}
            />
          </div>
        </>
      )}
    </section>
  );
}

/** The newest owner events across all challenges, named from the challenges already loaded. */
function RecentActivity({
  client,
  scope,
  challenges,
  serverTime,
}: {
  client: ReturnType<typeof createReportingClient>;
  scope: CreatorSnapshot['scope'];
  challenges: ChallengeDto[];
  serverTime: string;
}) {
  const query = useHomeSummary(client, scope);
  const names = new Map(
    challenges.map((item) => [
      item.id,
      item.contentAvailability === 'available' ? item.terms.text : null,
    ]),
  );
  const rows = [...(query.data?.data.recentActivity.items ?? [])]
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, 5);
  const now = Date.parse(serverTime);
  return (
    <section className="dash-card dash-activity" aria-labelledby="dash-activity-title">
      <header className="dash-card__head">
        <h2 id="dash-activity-title">Recent activity</h2>
        <NavigationLink to="/challenges" className="dash-card__more">
          View history
          <ChevronRight size={14} aria-hidden="true" />
        </NavigationLink>
      </header>
      {query.isPending ? (
        <p className="dash-card__empty">Loading activity…</p>
      ) : query.isError ? (
        <p className="dash-card__empty">Activity couldn’t be loaded right now.</p>
      ) : rows.length === 0 ? (
        <p className="dash-card__empty">
          Nothing yet. Accepted challenges, contributions and completions show up here.
        </p>
      ) : (
        <ul className="dash-activity__list">
          {rows.map((row) => {
            const Icon = activityIcons[row.kind];
            return (
              <li key={row.id} data-kind={row.kind}>
                <span className="dash-activity__icon" aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className="dash-activity__text">
                  <strong>{activityText[row.kind]}</strong>
                  <NavigationLink to={'/challenges/' + row.challengeId}>
                    {names.get(row.challengeId) ?? 'Open challenge'}
                  </NavigationLink>
                </span>
                <time dateTime={row.occurredAt}>{timeAgo(Date.parse(row.occurredAt), now)}</time>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const phaseLabel: Record<StreamPhase, string> = {
  collect: 'Ready to collect',
  pick: 'Picking a challenge',
  fund: 'Funding is live',
  deliver: 'Goal reached',
  done: 'Challenge completed',
};

/**
 * The creator home: one place for the whole stream loop. Collection (start, live round, picking
 * an idea) arrives as `stage` from the collection feature; live challenges come from the owner's
 * current funding windows. Nothing here is inferred or invented.
 */
export function DashboardHome({
  name,
  session,
  scope,
  stage,
  stageState,
  obs,
  readiness,
  readinessCount,
}: {
  /** The creator's display name for the greeting, when known. */
  name: string | null;
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  stage: ReactNode;
  stageState: StageState;
  obs: ReactNode;
  /** Checklist rows; each reports its state through `report` so the header can count them. */
  readiness: (report: (id: string, state: ReadyState) => void) => ReactNode;
  readinessCount: number;
}) {
  const [checks, setChecks] = useState<Record<string, ReadyState>>({});
  const report = useCallback(
    (id: string, state: ReadyState) =>
      setChecks((previous) => (previous[id] === state ? previous : { ...previous, [id]: state })),
    [],
  );
  const readyCount = Object.values(checks).filter((state) => state === 'ready').length;
  const allReady = readyCount === readinessCount;
  const missing = Object.values(checks).some((state) => state === 'todo');
  const [client] = useState(() => createReportingClient(session));
  const query = useChallengePages(client, scope, true);
  const items = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const live = liveChallenges(items);
  const serverTime = query.data?.pages[0]?.serverTime ?? new Date().toISOString();
  const [hidden, setHidden] = useState(() => hiddenCompletedChallenge());
  const latest = recentlyCompleted(items, Date.parse(serverTime));
  const completed = latest && latest.id !== hidden ? latest : null;
  const phase = streamPhase(stageState, live, completed);

  // A funding window may close while the page is open: re-check once the nearest deadline passes.
  const nextDeadline = live
    .filter((item) => item.funding.state === 'pending')
    .map((item) => Date.parse(item.fundingWindow?.effectiveClosesAt ?? item.terms.fundingClosesAt))
    .sort((a, b) => a - b)[0];
  useEffect(() => {
    if (nextDeadline === undefined) return;
    const wait = nextDeadline - Date.parse(serverTime) + 1500;
    if (wait <= 0 || wait > 6 * 3_600_000) return;
    const timer = window.setTimeout(() => void query.refetch(), wait);
    return () => window.clearTimeout(timer);
  }, [nextDeadline, serverTime, query]);

  const live_ = stageState === 'live';
  const status = live_
    ? 'Collecting ideas'
    : phase === 'collect' && missing
      ? 'Setup incomplete'
      : phaseLabel[phase];
  const tone = live_ || phase !== 'collect' ? 'live' : missing ? 'warn' : allReady ? 'ok' : 'idle';

  // Starting or running a collection takes the whole screen; everything else steps aside.
  // Hidden parts render null in place, so the stage keeps its spot and its state.
  const focus = stageState === 'setup' || stageState === 'live' || stageState === 'review';
  return (
    <div className="dash-home" data-phase={phase} data-focus={focus || undefined}>
      {focus ? null : (
        <header className="dash-hero">
          <div>
            <h1>{name ? `Welcome back, ${name}.` : 'Dashboard'}</h1>
            <p>{intro[phase]}</p>
          </div>
          <span className="dash-hero__status" data-tone={tone}>
            <span aria-hidden="true" />
            {status}
          </span>
        </header>
      )}

      {focus ? null : (
        <LiveChallenges
          client={client}
          scope={scope}
          challenges={live}
          serverTime={serverTime}
          checking={query.isRefetching}
          error={query.error}
          onCheck={() => {
            void scope.queryClient.resetQueries({
              queryKey: scope.key(['challenge-history', true]),
              exact: true,
            });
          }}
        />
      )}

      {!focus && phase === 'done' && completed ? (
        <CompletedChallenge
          challenge={completed}
          onHide={() => {
            hideCompletedChallenge(completed.id);
            setHidden(completed.id);
          }}
        />
      ) : null}

      <div className="dash-home__grid">
        <div className="dash-home__stage">
          <div className="dash-launch" data-idle={stageState === 'idle' || undefined}>
            {stageState === 'idle' ? <span className="dash-launch__fx" aria-hidden="true" /> : null}
            {stage}
          </div>
          {focus ? null : <Snapshot client={client} scope={scope} />}
          {focus ? null : (
            <RecentActivity
              client={client}
              scope={scope}
              challenges={items}
              serverTime={serverTime}
            />
          )}
        </div>
        {focus ? null : (
          <aside className="dash-home__side" aria-label="Stream tools">
            <section className="dash-card dash-ready" aria-labelledby="dash-ready-title">
              <header className="dash-card__head">
                <h2 id="dash-ready-title">Stream readiness</h2>
                <span className="dash-ready__count" data-done={allReady || undefined}>
                  {readyCount}/{readinessCount}
                </span>
              </header>
              <div
                className="dash-ready__bar"
                role="progressbar"
                aria-label="Setup steps ready"
                aria-valuemin={0}
                aria-valuemax={readinessCount}
                aria-valuenow={readyCount}
                data-done={allReady || undefined}
              >
                <span style={{ width: `${(readyCount / readinessCount) * 100}%` }} />
              </div>
              <ul className="dash-ready__list">{readiness(report)}</ul>
              <p className="dash-ready__foot" data-done={allReady || undefined}>
                {allReady
                  ? 'Your stream setup is ready.'
                  : missing
                    ? 'Finish the remaining setup steps.'
                    : 'Checking your setup…'}
                <NavigationLink to="/integrations">
                  Manage connections
                  <ArrowUpRight size={13} aria-hidden="true" />
                </NavigationLink>
              </p>
            </section>
            {obs}
            <section className="dash-card dash-help" aria-labelledby="dash-help-title">
              <h2 id="dash-help-title">
                <Headset size={16} aria-hidden="true" />
                Need help?
              </h2>
              <p>Questions about a stream, a payment or your overlay? We’ll help you out.</p>
              <p className="dash-help__links">
                <NavigationLink to="/support">
                  Creator support
                  <ArrowUpRight size={13} aria-hidden="true" />
                </NavigationLink>
                <NavigationLink to="/onboarding">
                  Setup guide
                  <ArrowUpRight size={13} aria-hidden="true" />
                </NavigationLink>
              </p>
            </section>
          </aside>
        )}
      </div>
    </div>
  );
}
