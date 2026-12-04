import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertCircle, ChevronRight } from 'lucide-react';
import { Button } from '@/design-system/button';
import { moneyDisplay } from '@/design-system/money-display';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createReportingClient, fundingLabel, reportTime } from '@/services/reporting/index';
import { useChallengePages } from './challenge-pages';
import type { ChallengesView } from './challenges-view';
import './reporting.css';

function pastStatus(item: {
  funding: { state: 'pending' | 'funded' | 'unsuccessful' };
  performance: { state: string };
}) {
  if (item.performance.state === 'declared_complete')
    return { label: 'Completed', tone: 'complete' as const };
  if (item.funding.state === 'funded') return { label: 'Funded', tone: 'funded' as const };
  if (item.funding.state === 'unsuccessful')
    return { label: 'Not funded', tone: 'missed' as const };
  return { label: fundingLabel(item.funding.state), tone: 'pending' as const };
}

export type { ChallengesView } from './challenges-view';

const ACTIVITY_PAGE_SIZE = 10;

function challengeHref(id: string, origin: 'dashboard' | 'challenges', view: ChallengesView) {
  return `/challenges/${id}?from=${origin}&view=${view}`;
}

function ActivityPager({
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
    <nav className="challenges-board__pager" aria-label="Recent activity pages">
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

function ChallengesMenu({
  view,
  collectedCount,
  pastCount,
  onPick,
}: {
  view: ChallengesView;
  collectedCount: number | null;
  pastCount: number | null;
  onPick: (next: ChallengesView) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label =
    view === 'collected'
      ? `Collected challenges (${collectedCount ?? '…'})`
      : `Past challenges (${pastCount ?? '…'})`;

  return (
    <div className="challenges-menu" ref={root}>
      <button
        type="button"
        className={'challenges-menu__trigger' + (open ? ' is-open' : '')}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{label}</span>
        <span className="challenges-menu__chevron" aria-hidden="true" />
      </button>
      {open ? (
        <ul className="challenges-menu__list" role="listbox" aria-label="Challenge list">
          <li role="presentation">
            <button
              type="button"
              role="option"
              aria-selected={view === 'collected'}
              className={view === 'collected' ? 'is-active' : undefined}
              onClick={() => {
                onPick('collected');
                setOpen(false);
              }}
            >
              Collected challenges ({collectedCount ?? '…'})
            </button>
          </li>
          <li role="presentation">
            <button
              type="button"
              role="option"
              aria-selected={view === 'past'}
              className={view === 'past' ? 'is-active' : undefined}
              onClick={() => {
                onPick('past');
                setOpen(false);
              }}
            >
              Past challenges ({pastCount ?? '…'})
            </button>
          </li>
        </ul>
      ) : null}
    </div>
  );
}

export function ChallengesBoard({
  session,
  snapshot,
  view,
  onView,
  origin,
  packed = false,
  pastOnly = false,
  collectedOnly = false,
  collected,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  view: ChallengesView;
  onView: (next: ChallengesView) => void;
  origin: 'dashboard' | 'challenges';
  /** Flatten chrome when nested inside the dashboard pack. */
  packed?: boolean;
  /** History page: past challenges only. */
  pastOnly?: boolean;
  /** Collection page: same Collected challenges board, no Past switcher. */
  collectedOnly?: boolean;
  /** Composed in routes/ from suggestion-review. */
  collected?: (onCount: (count: number | null) => void) => ReactNode;
}) {
  const scope = snapshot.scope;
  const [client] = useState(() => createReportingClient(session));
  const [collectedCount, setCollectedCount] = useState<number | null>(null);
  const [activityPage, setActivityPage] = useState(0);
  const past = useChallengePages(client, scope, false);
  const pastItems = [
    ...new Map(
      (past.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const pastCount = past.isPending ? null : pastItems.length;
  const activeView: ChallengesView = pastOnly ? 'past' : collectedOnly ? 'collected' : view;
  const activityResetKey = `${activeView}:${pastItems.length}`;
  const [activityKey, setActivityKey] = useState(activityResetKey);
  if (activityKey !== activityResetKey) {
    setActivityKey(activityResetKey);
    setActivityPage(0);
  }
  const activityPageCount = Math.max(1, Math.ceil(pastItems.length / ACTIVITY_PAGE_SIZE));
  const safeActivityPage = Math.min(activityPage, activityPageCount - 1);
  const pagedPastItems = pastItems.slice(
    safeActivityPage * ACTIVITY_PAGE_SIZE,
    safeActivityPage * ACTIVITY_PAGE_SIZE + ACTIVITY_PAGE_SIZE,
  );
  const badge =
    activeView === 'collected' ? (collectedCount ?? '…') : past.isPending ? '…' : pastItems.length;

  // One page header + one filter control — avoid repeating "Collected challenges".
  const boardTitle = pastOnly
    ? 'Past challenges'
    : collectedOnly
      ? 'Collected challenges'
      : 'Recent Activity';
  return (
    <section
      className={
        'challenges-board' +
        (packed ? ' is-packed' : '') +
        (pastOnly ? ' is-history' : '') +
        (collectedOnly ? ' is-collected' : '')
      }
      aria-labelledby="challenges-board-title"
    >
      <div className="challenges-board__head">
        <div className="challenges-board__title">
          <h2 id="challenges-board-title">{boardTitle}</h2>
          <span className="challenges-board__badge" aria-label={`${badge} challenges`}>
            {badge}
          </span>
        </div>
        {collectedOnly || pastOnly || origin === 'dashboard' ? null : (
          <ChallengesMenu
            view={view}
            collectedCount={collectedCount}
            pastCount={pastCount}
            onPick={onView}
          />
        )}
      </div>

      <div className="challenges-board__panel">
        {activeView === 'collected' ? (
          (collected?.(setCollectedCount) ?? null)
        ) : past.isError ? (
          <div className="challenges-board__empty challenges-board__empty--error" role="alert">
            <AlertCircle className="challenges-board__empty-icon" size={28} aria-hidden="true" />
            <p className="challenges-board__empty-title">Couldn’t load challenges</p>
            <p>Check your connection, then try again.</p>
            <Button
              tone="secondary"
              onClick={() => {
                void past.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : past.isPending || (past.isFetching && !past.data) ? (
          <div className="challenges-board__empty" role="status">
            <p>Loading past challenges…</p>
          </div>
        ) : pastItems.length === 0 ? (
          <div className="challenges-board__empty">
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
            <p className="challenges-board__empty-title">No past challenges yet</p>
            <p className="challenges-board__empty-lede">
              Accepted challenges show up here after a collection ends.
            </p>
          </div>
        ) : (
          <>
            <ol className="challenges-board__past">
              {pagedPastItems.map((item, index) => {
                const author = item.authors[0]?.displayName ?? 'Viewer';
                const title =
                  item.contentAvailability === 'available'
                    ? (item.terms.text ?? 'Challenge')
                    : 'Challenge content unavailable';
                const status = pastStatus(item);
                const amount = moneyDisplay(item.funding.eligibleGross, item.terms.goal.currency);
                const absoluteIndex = safeActivityPage * ACTIVITY_PAGE_SIZE + index;
                return (
                  <li key={item.id}>
                    <a
                      className="challenges-board__past-row"
                      href={challengeHref(item.id, origin, activeView)}
                    >
                      <span className="challenges-board__past-num" aria-hidden="true">
                        {absoluteIndex + 1}
                      </span>
                      <span className="challenges-board__past-copy">
                        <span className="challenges-board__past-title">
                          <strong>{title}</strong>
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
                          {item.acceptedAt ? ` · ${reportTime(item.acceptedAt)}` : ''}
                        </span>
                      </span>
                      <span className="challenges-board__past-earn" aria-label={`Earned ${amount}`}>
                        <span className="challenges-board__past-earn-label">Earned</span>
                        <span className="challenges-board__past-earn-value">{amount}</span>
                      </span>
                      <span className="challenges-board__past-go" aria-hidden="true">
                        <ChevronRight size={18} />
                      </span>
                    </a>
                  </li>
                );
              })}
            </ol>
            <ActivityPager
              page={safeActivityPage}
              pageCount={activityPageCount}
              onPage={(next) => {
                setActivityPage(next);
                if (past.hasNextPage && (next + 1) * ACTIVITY_PAGE_SIZE >= pastItems.length) {
                  void past.fetchNextPage();
                }
              }}
            />
          </>
        )}
      </div>
    </section>
  );
}
