import { ContentState } from '@/design-system/content-state';
import { Timer } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '@/design-system/button';
import { NavigationLink } from '@/design-system/navigation-link';
import { Panel } from '@/design-system/panel';
import { StatusBadge } from '@/design-system/status-badge';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import {
  createReportingClient,
  fundingLabel,
  moneyText,
  performanceLabel,
  reportTime,
} from '@/services/reporting/index';
import { FundingCloseTime } from './funding-close-time';
import { useChallengePages } from './challenge-pages';
import './reporting.css';

function CurrentChallenges({
  session,
  scope,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
}) {
  const [client] = useState(() => createReportingClient(session));
  const query = useChallengePages(client, scope, true);
  const items = new Map(
    query.data?.pages.flatMap(({ data, serverTime }) =>
      data.items.map((challenge) => [challenge.id, { challenge, serverTime }] as const),
    ),
  );
  return (
    <Panel title="Current funding windows">
      <p className="report-muted">
        Open at the last server check. Each challenge has its own deadline and funding status.
        Closed windows stay in challenge history.
      </p>
      {query.isError ? (
        <p role="status">Current funding windows are unavailable.</p>
      ) : query.isPending || query.isRefetching ? (
        <p role="status">Checking current funding windows…</p>
      ) : items.size === 0 ? (
        <ContentState kind="empty" title="Nothing open right now" icon={Timer} compact>
          No open funding windows were returned.
        </ContentState>
      ) : (
        <ul className="dashboard-challenges">
          {[...items.values()].map(({ challenge, serverTime }) => {
            const deadline =
              challenge.fundingWindow?.effectiveClosesAt ?? challenge.terms.fundingClosesAt;
            return (
              <li key={challenge.id}>
                <h3>
                  <NavigationLink to={'/challenges/' + challenge.id}>
                    {challenge.contentAvailability === 'available'
                      ? (challenge.terms.text ?? 'View challenge')
                      : 'Challenge content unavailable'}
                  </NavigationLink>
                </h3>
                <p>
                  <StatusBadge>{fundingLabel(challenge.funding.state)}</StatusBadge>{' '}
                  {performanceLabel(challenge.performance.state)}
                </p>
                <p>
                  {moneyText(challenge.funding.eligibleGross, challenge.terms.goal.currency)}{' '}
                  eligible ·{' '}
                  {moneyText(challenge.terms.goal.amountMinor, challenge.terms.goal.currency)} goal
                </p>
                {!challenge.funding.checkoutAvailability.available ? (
                  <p>Checkout unavailable at last check.</p>
                ) : null}
                <p className="report-muted">
                  Funding deadline{' '}
                  <FundingCloseTime
                    deadline={deadline}
                    serverTime={serverTime}
                    open={challenge.funding.state === 'pending'}
                  />{' '}
                  · Checked <time dateTime={serverTime}>{reportTime(serverTime)}</time>
                </p>
              </li>
            );
          })}
        </ul>
      )}
      <div className="report-actions">
        <Button
          tone="quiet"
          busy={query.isRefetching}
          disabled={query.isFetchingNextPage}
          onClick={() => {
            void scope.queryClient.resetQueries({
              queryKey: scope.key(['challenge-history', true]),
              exact: true,
            });
          }}
        >
          Check funding windows
        </Button>
        {query.hasNextPage && !query.isError ? (
          <Button
            tone="secondary"
            busy={query.isFetchingNextPage}
            disabled={query.isRefetching}
            onClick={() => {
              void query.fetchNextPage();
            }}
          >
            Load more funding windows
          </Button>
        ) : null}
        <NavigationLink to="/challenges">View challenge history</NavigationLink>
      </div>
    </Panel>
  );
}

export function DashboardHome({
  session,
  scope,
  collection,
  obs,
  connections,
  receiving,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  collection: ReactNode;
  obs: ReactNode;
  connections: ReactNode;
  receiving: ReactNode;
}) {
  return (
    <>
      <header className="report-heading">
        <span>Your stream · Creator workspace</span>
        <h1>Dashboard</h1>
        <p>
          Manage your collection, follow accepted challenges, and check the services you use on
          stream.
        </p>
      </header>
      <div className="dashboard-workspace">
        <div className="dashboard-workspace__stream">
          {collection}
          <CurrentChallenges session={session} scope={scope} />
        </div>
        <div className="dashboard-workspace__setup">
          {obs}
          <Panel title="Stream setup">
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
            <nav className="dashboard-workspace__links" aria-label="Creator setup shortcuts">
              <NavigationLink to="/onboarding">Setup guide</NavigationLink>
              <NavigationLink to="/account">Account settings</NavigationLink>
              <NavigationLink to="/support">Creator support</NavigationLink>
            </nav>
          </Panel>
        </div>
      </div>
    </>
  );
}
