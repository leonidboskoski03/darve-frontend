import { TitleRow } from '@/design-system/info-tip';
import { useEffect, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { NavigationLink } from '@/design-system/navigation-link';
import { Panel } from '@/design-system/panel';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createReportingClient } from '@/services/reporting/index';
import { useChallengePages } from './challenge-pages';
import { LiveChallenges } from './live-challenges';
import {
  liveChallenges,
  streamPhase,
  streamSteps,
  type StageState,
  type StreamPhase,
} from './dashboard-model';
import './reporting.css';
import './dashboard-home.css';

const intro: Record<StreamPhase, string> = {
  collect: 'Start a collection and let chat pitch your next challenge.',
  pick: 'Your viewers sent ideas. Pick the one you want to do on stream.',
  fund: 'Your challenge is live. Share the payment link and watch the goal fill up.',
  deliver: 'Goal reached. Do the challenge on stream, then mark it completed.',
};

function StreamLoop({ phase }: { phase: StreamPhase }) {
  const current = streamSteps.findIndex((step) => step.id === phase);
  return (
    <ol className="stream-loop" aria-label="Where you are in the stream loop">
      {streamSteps.map((step, index) => {
        const state = index < current ? 'done' : index === current ? 'current' : 'todo';
        return (
          <li
            key={step.id}
            className="stream-loop__step"
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="stream-loop__marker" aria-hidden="true">
              {state === 'done' ? <Check size={14} strokeWidth={3} /> : index + 1}
            </span>
            <span className="stream-loop__text">
              <strong>{step.label}</strong>
              <small>{step.hint}</small>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The creator home: one place for the whole stream loop. Collection (start, live round, picking
 * an idea) arrives as `stage` from the collection feature; live challenges come from the owner's
 * current funding windows. Nothing here is inferred or invented.
 */
export function DashboardHome({
  session,
  scope,
  stage,
  stageState,
  obs,
  connections,
  receiving,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  stage: ReactNode;
  stageState: StageState;
  obs: ReactNode;
  connections: ReactNode;
  receiving: ReactNode;
}) {
  const [client] = useState(() => createReportingClient(session));
  const query = useChallengePages(client, scope, true);
  const items = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const live = liveChallenges(items);
  const serverTime = query.data?.pages[0]?.serverTime ?? new Date().toISOString();
  const phase = streamPhase(stageState, live);
  const focused = stageState === 'live' || stageState === 'review' || stageState === 'setup';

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

  return (
    <div className="dash-home" data-phase={phase}>
      <header className="dash-home__head">
        <span className="dash-home__eyebrow">Your stream</span>
        <TitleRow
          topic="the dashboard"
          info="Your stream home. Start a collection, pick the idea you like best, then follow its funding until you mark it completed."
        >
          <h1>Dashboard</h1>
        </TitleRow>
        <p>{intro[phase]}</p>
      </header>
      <StreamLoop phase={phase} />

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

      <div className={'dash-home__grid' + (focused ? ' is-focused' : '')}>
        <div className="dash-home__stage">{stage}</div>
        <aside className="dash-home__side" aria-label="Stream tools">
          {obs}
          <Panel title="Stream setup" className="dash-setup">
            <h3>Streaming connections</h3>
            {connections}
            <p>
              <NavigationLink to="/integrations">Manage connections</NavigationLink>
            </p>
            <h3>Receiving in the test environment</h3>
            {receiving}
            <p>
              <NavigationLink to="/account/payments">Open payout settings</NavigationLink>
            </p>
            <nav className="dash-setup__links" aria-label="Creator setup shortcuts">
              <NavigationLink to="/onboarding">Setup guide</NavigationLink>
              <NavigationLink to="/challenges">Past challenges</NavigationLink>
              <NavigationLink to="/support">Creator support</NavigationLink>
            </nav>
          </Panel>
        </aside>
      </div>
    </div>
  );
}
