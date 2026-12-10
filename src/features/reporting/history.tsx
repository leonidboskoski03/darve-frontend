import { TitleRow } from '@/design-system/info-tip';
import { useEffect, useMemo } from 'react';
import { AlertCircle, ChevronRight } from 'lucide-react';
import { Button } from '@/design-system/button';
import { moneyDisplay } from '@/design-system/money-display';
import { createReportingClient, publicPaymentLink } from '@/services/reporting/index';
import { challengeActions, challengeTone } from './challenge-model';
import { ChallengeQuickActions } from './challenge-insights';
import { localTime } from '@/shared/creator-time';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useChallengePages } from './challenge-pages';
import { HISTORY_PAGE_SIZE, pastStatus } from './history-model';
import { HistorySummary } from './history-summary';
import { fundedPercent } from './dashboard-model';
import './reporting.css';
import './history.css';

function HistoryPager({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (next: number) => void;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav className="challenges-board__pager" aria-label="Past challenge pages">
      <button
        type="button"
        className="challenges-board__pager-btn"
        disabled={page <= 0}
        onClick={() => onPage(page - 1)}
      >
        Prev
      </button>
      <ol className="challenges-board__pager-pages">
        {Array.from({ length: pageCount }, (_, index) => (
          <li key={index}>
            <button
              type="button"
              className={'challenges-board__pager-page' + (index === page ? ' is-active' : '')}
              aria-current={index === page ? 'page' : undefined}
              aria-label={`Page ${index + 1}`}
              onClick={() => onPage(index)}
            >
              {index + 1}
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="challenges-board__pager-btn"
        disabled={page >= pageCount - 1}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

function EmptyIcon() {
  return (
    <svg
      className="challenges-board__empty-icon"
      viewBox="0 0 48 48"
      width="48"
      height="48"
      aria-hidden="true"
    >
      <rect
        x="11"
        y="9"
        width="26"
        height="32"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M18 9h12v4H18z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M17 22h14M17 28h14M17 34h10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** History: every retained accepted challenge, newest first, seven per page. */
export function History({
  session,
  snapshot,
  page,
  onPage,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  /** Zero-based page, kept in the URL by the route. */
  page: number;
  onPage: (next: number) => void;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const query = useChallengePages(client, snapshot.scope, false);
  const items = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((entry) => entry.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const loadedPages = Math.max(1, Math.ceil(items.length / HISTORY_PAGE_SIZE));
  // One more page while the server says more records exist; reaching it loads them.
  const pageCount = loadedPages + (query.hasNextPage ? 1 : 0);
  const current = Math.min(Math.max(0, page), pageCount - 1);
  const shown = items.slice(current * HISTORY_PAGE_SIZE, (current + 1) * HISTORY_PAGE_SIZE);
  const waitingForMore =
    shown.length < HISTORY_PAGE_SIZE && query.hasNextPage && current >= loadedPages - 1;
  const { fetchNextPage, isFetchingNextPage, isError } = query;
  useEffect(() => {
    if (waitingForMore && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [waitingForMore, isFetchingNextPage, isError, fetchNextPage]);

  return (
    <div className="history-page">
      <div className="challenges-board__head history-head">
        <div className="challenges-board__title">
          <TitleRow
            topic="past challenges"
            info="Every challenge you accepted, newest first. Open one to see its funding, refunds and whether you marked it completed."
          >
            <h1 id="history-title">Past challenges</h1>
          </TitleRow>
        </div>
      </div>
      <HistorySummary session={session} scope={snapshot.scope} />
      <section className="challenges-board is-history" aria-labelledby="history-title">
        <div className="challenges-board__panel">
          {query.isError && !query.data ? (
            <div className="challenges-board__empty challenges-board__empty--error" role="alert">
              <AlertCircle className="challenges-board__empty-icon" size={28} aria-hidden="true" />
              <p className="challenges-board__empty-title">Couldn’t load challenges</p>
              <p>Check your connection, then try again.</p>
              <Button
                tone="secondary"
                onClick={() => {
                  void query.refetch();
                }}
              >
                Try again
              </Button>
            </div>
          ) : query.isPending ? (
            <div className="challenges-board__empty" role="status">
              <p>Loading past challenges…</p>
            </div>
          ) : items.length === 0 ? (
            <div className="challenges-board__empty">
              <EmptyIcon />
              <p className="challenges-board__empty-title">No past challenges yet</p>
              <p className="challenges-board__empty-lede">
                Accepted challenges show up here after a collection ends.
              </p>
            </div>
          ) : (
            <>
              {shown.length === 0 ? (
                <div className="challenges-board__empty" role="status">
                  <p>Loading more challenges…</p>
                </div>
              ) : (
                <ol className="challenges-board__past" start={current * HISTORY_PAGE_SIZE + 1}>
                  {shown.map((item, index) => {
                    const author = item.authors[0]?.displayName ?? 'Viewer';
                    const title =
                      item.contentAvailability === 'available'
                        ? (item.terms.text ?? 'Challenge')
                        : 'Challenge content unavailable';
                    const status = pastStatus(item);
                    const tone = challengeTone(item);
                    const href = `/challenges/${item.id}${current > 0 ? `?page=${current + 1}` : ''}`;
                    const currency = item.terms.goal.currency;
                    const amount = moneyDisplay(item.funding.eligibleGross, currency);
                    const percent =
                      item.funding.state === 'funded'
                        ? 100
                        : fundedPercent(item.funding.eligibleGross, item.terms.goal.amountMinor);
                    return (
                      <li key={item.id}>
                        <div className="challenges-board__past-row">
                          <span className="challenges-board__past-num" aria-hidden="true">
                            {current * HISTORY_PAGE_SIZE + index + 1}
                          </span>
                          <span className="challenges-board__past-copy">
                            <span className="challenges-board__past-title">
                              <strong title={title}>
                                <a className="challenges-board__past-link" href={href}>
                                  {title}
                                </a>
                              </strong>
                              <span
                                className={
                                  'challenges-board__past-badge challenges-board__past-badge--' +
                                  status.tone
                                }
                              >
                                {status.label}
                              </span>
                            </span>
                            <span className="challenges-board__past-meta">
                              {author}
                              {item.acceptedAt ? ` · ${localTime(item.acceptedAt)}` : ''}
                            </span>
                            <span className="challenges-board__past-goal">
                              <span
                                className="challenges-board__past-bar"
                                data-tone={status.tone}
                                aria-hidden="true"
                              >
                                <span style={{ width: `${percent}%` }} />
                              </span>
                              <span>
                                {percent}% of {moneyDisplay(item.terms.goal.amountMinor, currency)}{' '}
                                goal
                              </span>
                            </span>
                          </span>
                          <ChallengeQuickActions
                            challenge={item}
                            actions={challengeActions(tone, publicPaymentLink(item) !== null)}
                            detailHref={href}
                            compact
                          />
                          <span className="challenges-board__past-earn">
                            <span className="challenges-board__past-earn-label">Earned</span>
                            <span className="challenges-board__past-earn-value">{amount}</span>
                          </span>
                          <span className="challenges-board__past-go" aria-hidden="true">
                            <ChevronRight size={18} strokeWidth={2.5} />
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
              {query.isError ? (
                <p className="report-muted" role="alert">
                  More challenges couldn’t load.{' '}
                  <Button tone="secondary" onClick={() => void query.fetchNextPage()}>
                    Try again
                  </Button>
                </p>
              ) : null}
              <HistoryPager page={current} pageCount={pageCount} onPage={onPage} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}
