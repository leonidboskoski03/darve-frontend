import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createReportingClient, fundingLabel, moneyText } from '@/services/reporting/index';
import { useChallengePages } from './challenge-pages';
import type { ChallengesView } from './challenges-view';
import './reporting.css';

export type { ChallengesView } from './challenges-view';

function challengeHref(id: string, origin: 'dashboard' | 'challenges', view: ChallengesView) {
  return `/challenges/${id}?from=${origin}&view=${view}`;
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
  const past = useChallengePages(client, scope, false);
  const pastItems = [
    ...new Map(
      (past.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const pastCount = past.isPending ? null : pastItems.length;
  const activeView: ChallengesView = pastOnly ? 'past' : collectedOnly ? 'collected' : view;
  const badge =
    activeView === 'collected' ? (collectedCount ?? '…') : past.isPending ? '…' : pastItems.length;
  const boardTitle = pastOnly
    ? 'History'
    : collectedOnly
      ? 'Collected challenges'
      : 'Collected Challenges';
  const copy =
    activeView === 'collected'
      ? {
          title: 'Collected Challenges',
          hint: <>Accept one idea from this round. Others stay available.</>,
        }
      : {
          title: 'Past Challenges',
          hint: 'Open a challenge to see Challenge, Analytics, and Ideas.',
        };

  return (
    <section
      className={'challenges-board' + (packed ? ' is-packed' : '')}
      aria-labelledby="challenges-board-title"
    >
      <div className="challenges-board__head">
        <div className="challenges-board__title">
          <h2 id="challenges-board-title">{boardTitle}</h2>
          <span className="challenges-board__badge" aria-label={`${badge} challenges`}>
            {badge}
          </span>
        </div>
        {pastOnly || collectedOnly ? null : (
          <ChallengesMenu
            view={view}
            collectedCount={collectedCount}
            pastCount={pastCount}
            onPick={onView}
          />
        )}
      </div>

      <div className="challenges-board__panel">
        {collectedOnly ? (
          <p className="challenges-board__hint">{copy.hint}</p>
        ) : packed ? (
          <p className="challenges-board__hint">{copy.hint}</p>
        ) : (
          <div className="challenges-board__intro">
            <span className="challenges-board__info" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16">
                <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.7" />
                <path fill="currentColor" d="M11.25 10.2h1.5v6.3h-1.5zm0-3.15h1.5v1.5h-1.5z" />
              </svg>
            </span>
            <div>
              <strong>{copy.title}</strong>
              <p>{copy.hint}</p>
            </div>
          </div>
        )}

        {activeView === 'collected' ? (
          (collected?.(setCollectedCount) ?? null)
        ) : past.isError ? (
          <div className="challenges-board__empty" role="status">
            <p>Couldn’t load challenges.</p>
          </div>
        ) : past.isPending || (past.isFetching && !past.data) ? (
          <div className="challenges-board__empty" role="status">
            <p>Loading…</p>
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
            <p>No completed challenges yet.</p>
          </div>
        ) : (
          <>
            <ol className="challenges-board__past">
              {pastItems.map((item, index) => {
                const author = item.authors[0]?.displayName ?? 'Viewer';
                const title =
                  item.contentAvailability === 'available'
                    ? (item.terms.text ?? 'Challenge')
                    : 'Challenge content unavailable';
                return (
                  <li key={item.id}>
                    <div className="challenges-board__past-row">
                      <span className="challenges-board__past-num" aria-hidden="true">
                        {index + 1}.
                      </span>
                      <span className="challenges-board__past-copy">
                        <strong>{title}</strong>
                        <span>
                          {author} · {fundingLabel(item.funding.state)} ·{' '}
                          {moneyText(item.terms.goal.amountMinor, item.terms.goal.currency)}
                        </span>
                      </span>
                      <a
                        className="challenges-board__open"
                        href={challengeHref(item.id, origin, activeView)}
                      >
                        Open
                      </a>
                    </div>
                  </li>
                );
              })}
            </ol>
            {past.hasNextPage ? (
              <button
                type="button"
                className="challenges-board__more"
                disabled={past.isFetchingNextPage}
                onClick={() => {
                  void past.fetchNextPage();
                }}
              >
                {past.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </button>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
