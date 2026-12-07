import { ContentState } from '@/design-system/content-state';
import { History as HistoryIcon } from 'lucide-react';
import { useMemo } from 'react';
import { Button } from '@/design-system/button';
import { SegmentedControl } from '@/design-system/segmented-control';

const historyOptions = [
  { value: 'all', label: 'All retained history' },
  { value: 'open', label: 'Open funding windows' },
] as const;
import {
  createReportingClient,
  moneyText,
  reportTime,
  fundingLabel,
  performanceLabel,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import { useChallengePages } from './challenge-pages';
import { FundingCloseTime } from './funding-close-time';
import { PublicChallengeActions } from './public-challenge-actions';
import './reporting.css';
export type HistoryFilter = 'all' | 'funding' | 'funded' | 'declared' | 'unsuccessful';
export function History({
  session,
  snapshot,
  current,
  filter,
  onFilters,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  current: boolean;
  filter: HistoryFilter;
  onFilters: (current: boolean, filter: HistoryFilter) => void;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const query = useChallengePages(client, snapshot.scope, current);
  const items = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const shown = items.filter(
    (item) =>
      filter === 'all' ||
      (filter === 'declared'
        ? item.performance.state === 'declared_complete'
        : filter === 'funded'
          ? item.funding.state === 'funded'
          : filter === 'funding'
            ? item.funding.state === 'pending'
            : item.funding.state === 'unsuccessful'),
  );
  const refresh = () =>
    snapshot.scope.queryClient.resetQueries({
      queryKey: snapshot.scope.key(['challenge-history', current]),
      exact: true,
    });
  return (
    <>
      <header className="report-heading">
        <span>Your stream · Your records</span>
        <h1>Challenge history</h1>
        <p>
          All retained accepted challenges stay here, including overlapping rounds and closed
          funding windows.
        </p>
      </header>
      <div className="report-actions">
        <SegmentedControl
          label="Show history"
          options={historyOptions}
          value={current ? 'open' : 'all'}
          onChange={(value) => onFilters(value === 'open', filter)}
        />
        <Button
          tone="secondary"
          busy={query.isFetching}
          onClick={() => {
            void refresh();
          }}
        >
          Refresh history
        </Button>
      </div>
      <label className="ds-field report-filter">
        <span className="ds-field__label">Filter loaded challenges</span>
        <select
          className="ds-input"
          value={filter}
          onChange={(event) => onFilters(current, event.target.value as HistoryFilter)}
        >
          <option value="all">All statuses</option>
          <option value="funding">Awaiting funding</option>
          <option value="funded">Goal recognized</option>
          <option value="declared">Streamer declared complete</option>
          <option value="unsuccessful">Funding unsuccessful</option>
        </select>
      </label>
      <ReportProblem error={query.error} />
      {query.isPending ? (
        <p role="status">Loading challenge history…</p>
      ) : query.isError ? null : (
        <>
          <p className="report-muted">
            Page snapshots read from {reportTime(query.data.pages[0]!.serverTime)} to{' '}
            {reportTime(query.data.pages.at(-1)!.serverTime)}. Refresh for current status.
          </p>
          <p className="report-muted">
            {items.length} retained challenges loaded; {shown.length} match this filter.{' '}
            {query.hasNextPage
              ? 'More pages are available.'
              : 'No further page was returned. Refresh for newly created records.'}{' '}
            Open funding windows uses the server's effective deadline; it is separate from
            performance status.
          </p>
          <div className="report-history">
            {shown.length === 0 ? (
              <ContentState
                kind="empty"
                level={2}
                title="No matching challenges"
                icon={HistoryIcon}
                action={<a href="/collection">Start a collection</a>}
              >
                {items.length === 0
                  ? 'Accepted challenges appear here once you run a collection.'
                  : 'Change the filter or load more pages to see other challenges.'}
              </ContentState>
            ) : (
              shown.map((item) => (
                <article className="report-panel" key={item.id}>
                  <span className="report-eyebrow">
                    {item.stream.provider} · {fundingLabel(item.funding.state)}
                  </span>
                  <h2>
                    <a href={'/challenges/' + item.id}>
                      {item.contentAvailability === 'available'
                        ? item.terms.text
                        : 'Challenge content unavailable'}
                    </a>
                  </h2>
                  <p>
                    {moneyText(item.terms.goal.amountMinor, item.terms.goal.currency)} goal ·{' '}
                    {performanceLabel(item.performance.state)}
                  </p>
                  <p className="report-muted">
                    Accepted {reportTime(item.acceptedAt)} · Funding closes{' '}
                    <FundingCloseTime
                      deadline={item.fundingWindow?.effectiveClosesAt ?? item.terms.fundingClosesAt}
                      serverTime={query.data.pages.at(-1)!.serverTime}
                      open={item.funding.state === 'pending'}
                    />
                  </p>
                  <div className="report-actions">
                    <a href={'/challenges/' + item.id}>View challenge</a>
                    <a href={'/collection/' + item.roundId + '/analytics'}>Round analytics</a>
                    <a href={'/collection/' + item.roundId + '/suggestions'}>Review round ideas</a>
                  </div>
                  <PublicChallengeActions challenge={item} />
                </article>
              ))
            )}
          </div>
          {query.hasNextPage && (
            <Button
              tone="secondary"
              busy={query.isFetchingNextPage}
              onClick={() => {
                void query.fetchNextPage();
              }}
            >
              Load more challenges
            </Button>
          )}
        </>
      )}
    </>
  );
}
