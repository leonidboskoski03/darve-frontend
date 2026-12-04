import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Pin, X, RotateCcw } from 'lucide-react';
import { Button } from '@/design-system/button';
import { createCollectionClient } from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import {
  createSuggestionClient,
  reviewMessage,
  type Suggestion,
  type ReviewPage,
  type AcceptedChallenge,
} from '@/services/suggestions/index';
import { AcceptDialog } from './accept-dialog';
import './review.css';

const ACTIVITY_PAGE_SIZE = 10;

function IdeasPager({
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

export function CollectedIdeas({
  session,
  snapshot,
  roundId: fixedRoundId,
  onCount,
  configure = true,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  roundId?: string;
  onCount?: (count: number | null) => void;
  /** When false, Accept opens challenge instead of Configure dialog. */
  configure?: boolean;
}) {
  const collection = useMemo(() => createCollectionClient(session), [session]);
  const client = useMemo(() => createSuggestionClient(session), [session]);
  const [listNotice, setListNotice] = useState<string | null>(null);
  const [activityPage, setActivityPage] = useState(0);
  const [selected, setSelected] = useState<{ item: Suggestion; page: ReviewPage } | null>(null);
  const [accepted, setAccepted] = useState<Pick<
    AcceptedChallenge,
    'id' | 'roundId' | 'suggestionId'
  > | null>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const returnFocus = useRef<string | null>(null);

  const currentRound = useQuery({
    queryKey: snapshot.scope.key(['collection-current', 'collected-ideas']),
    queryFn: ({ signal }) => collection.currentRound(signal),
    enabled: !fixedRoundId,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const roundId = fixedRoundId ?? currentRound.data ?? null;
  const roundError = fixedRoundId ? null : currentRound.error;
  const roundPending = fixedRoundId ? false : currentRound.isPending;

  useEffect(() => {
    if (selected || !returnFocus.current) return;
    const target = triggers.current.get(returnFocus.current);
    target?.focus();
    returnFocus.current = null;
  }, [selected]);

  const key = snapshot.scope.key(['suggestions', roundId ?? 'none']);
  const cache = snapshot.scope.queryClient;
  const query = useInfiniteQuery({
    queryKey: key,
    enabled: !!roundId,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => client.page(roundId!, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const pages = query.data?.pages ?? [];
  const first = pages[0];
  const rows = new Map<string, Suggestion>();
  for (const page of pages)
    for (const item of page.items)
      if ((rows.get(item.id)?.version ?? 0) <= item.version) rows.set(item.id, item);
  const items = [...rows.values()].sort((a, b) => a.rank - b.rank);
  const page = first ? { ...first, items } : null;
  const available = !query.isError && first?.analysis?.state === 'succeeded';
  const weight = (item: Suggestion) =>
    item.pinned && !item.dismissed ? 0 : item.dismissed ? 3 : item.isRecommended ? 1 : 2;
  const shown = [...items].sort((a, b) => weight(a) - weight(b) || a.rank - b.rank);
  const pinned = shown.filter((item) => item.pinned && !item.dismissed);
  const recommended = shown.filter((item) => item.isRecommended && !item.dismissed && !item.pinned);
  const rest = shown.filter(
    (item) =>
      !pinned.some((row) => row.id === item.id) && !recommended.some((row) => row.id === item.id),
  );
  const activeCount = shown.filter((item) => !item.dismissed).length;
  const ordered = [...pinned, ...recommended, ...rest];
  const activityPageCount = Math.max(1, Math.ceil(ordered.length / ACTIVITY_PAGE_SIZE));
  const safeActivityPage = Math.min(activityPage, activityPageCount - 1);
  const pagedOrdered = ordered.slice(
    safeActivityPage * ACTIVITY_PAGE_SIZE,
    safeActivityPage * ACTIVITY_PAGE_SIZE + ACTIVITY_PAGE_SIZE,
  );
  const pagedPinned = pagedOrdered.filter((item) => item.pinned && !item.dismissed);
  const pagedRecommended = pagedOrdered.filter(
    (item) => item.isRecommended && !item.dismissed && !item.pinned,
  );
  const pagedRest = pagedOrdered.filter(
    (item) =>
      !pagedPinned.some((row) => row.id === item.id) &&
      !pagedRecommended.some((row) => row.id === item.id),
  );
  const numbers = new Map(ordered.map((item, index) => [item.id, index + 1]));
  const roundAccepted =
    items.some((item) => item.selectedChallengeId !== null) || accepted !== null;

  const activityResetKey = `${roundId ?? 'none'}:${ordered.length}`;
  const [activityKey, setActivityKey] = useState(activityResetKey);
  if (activityKey !== activityResetKey) {
    setActivityKey(activityResetKey);
    setActivityPage(0);
  }

  useEffect(() => {
    if (roundPending || roundError) {
      onCount?.(null);
      return;
    }
    if (!roundId) {
      onCount?.(0);
      return;
    }
    if (query.isPending) {
      onCount?.(null);
      return;
    }
    onCount?.(activeCount);
  }, [roundPending, roundError, roundId, query.isPending, activeCount, onCount]);

  const refresh = async () => {
    await cache.cancelQueries({ queryKey: key, exact: true });
    await cache.resetQueries({ queryKey: key, exact: true });
  };

  const disposition = useMutation({
    mutationFn: async ({
      item,
      pinned,
      dismissed,
    }: {
      item: Suggestion;
      pinned: boolean;
      dismissed: boolean;
    }) => {
      await cache.cancelQueries({ queryKey: key, exact: true });
      return client.disposition(item, pinned, dismissed);
    },
    retry: false,
    onSuccess: (data) =>
      setListNotice(
        data.pinned
          ? `Idea ${data.rank} pinned.`
          : data.dismissed
            ? `Idea ${data.rank} marked not recommended.`
            : `Idea ${data.rank} restored.`,
      ),
    onSettled: () => query.refetch(),
  });

  const canAct = available && !query.isFetching && !disposition.isPending;

  const renderIdea = (item: Suggestion) => {
    const author = item.authors[0]?.displayName ?? 'Viewer';
    const number = numbers.get(item.id) ?? item.rank;
    return (
      <li
        key={item.id}
        className={
          'challenges-board__idea' + (item.dismissed ? ' challenges-board__idea--dismissed' : '')
        }
      >
        <span className="challenges-board__idea-num" aria-hidden="true">
          {number}.
        </span>
        <div className="challenges-board__idea-copy">
          <p className="challenges-board__idea-meta">
            <span>{author}</span>
            {item.pinned ? <span>Pinned</span> : null}
            {item.dismissed ? (
              <span className="challenges-board__idea-dismissed">Not recommended</span>
            ) : null}
          </p>
          <strong>{item.text}</strong>
        </div>
        <div className="challenges-board__idea-actions">
          <div className="challenges-board__idea-controls">
            {item.selectedChallengeId ? (
              <a
                className="challenges-board__open"
                href={`/challenges/${item.selectedChallengeId}?from=collection&view=collected`}
              >
                Open
              </a>
            ) : configure ? (
              <Button
                className="darve-cta darve-cta--compact"
                disabled={!canAct || roundAccepted || item.dismissed || selected !== null}
                onClick={(event) => {
                  triggers.current.set(item.id, event.currentTarget);
                  if (page) setSelected({ item, page });
                }}
              >
                Accept
              </Button>
            ) : (
              <span className="review-muted">Not accepted</span>
            )}
            <button
              type="button"
              className={'challenges-board__icon' + (item.pinned ? ' is-active' : '')}
              aria-label={`${item.pinned ? 'Unpin' : 'Pin'} idea ${number}`}
              title={item.pinned ? 'Unpin' : 'Pin for later'}
              disabled={!canAct || selected !== null || item.dismissed}
              onClick={() => disposition.mutate({ item, pinned: !item.pinned, dismissed: false })}
            >
              <Pin size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="challenges-board__icon challenges-board__icon--danger"
              aria-label={
                item.dismissed ? `Restore idea ${number}` : `Mark idea ${number} not recommended`
              }
              title={item.dismissed ? 'Restore' : 'Dismiss'}
              disabled={!canAct || selected !== null}
              onClick={() =>
                disposition.mutate({ item, pinned: false, dismissed: !item.dismissed })
              }
            >
              {item.dismissed ? (
                <RotateCcw size={16} aria-hidden="true" />
              ) : (
                <X size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </li>
    );
  };

  if (roundPending) {
    return (
      <div className="challenges-board__empty" role="status">
        <p>Loading…</p>
      </div>
    );
  }
  if (roundError) {
    return (
      <div className="challenges-board__empty" role="status">
        <p>Couldn’t load this round’s ideas.</p>
      </div>
    );
  }
  if (!roundId) {
    return (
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
        <p className="challenges-board__empty-title">No ideas yet</p>
        <p className="challenges-board__empty-lede">
          Start a collection and tell chat to type #darve + their idea.
        </p>
      </div>
    );
  }
  if (query.isPending) {
    return (
      <div className="challenges-board__empty" role="status">
        <p>Loading…</p>
      </div>
    );
  }
  if (query.isError) {
    return (
      <div className="challenges-board__empty" role="status">
        <p>{reviewMessage(query.error)}</p>
      </div>
    );
  }
  if (!available) {
    return (
      <div className="challenges-board__empty" role="status">
        <p>Waiting for ideas… tell chat to type #darve + their idea.</p>
      </div>
    );
  }
  if (shown.length === 0) {
    return (
      <div className="challenges-board__empty">
        <p>Waiting for ideas… tell chat to type #darve + their idea.</p>
      </div>
    );
  }

  return (
    <>
      {listNotice && !disposition.error ? <p role="status">{listNotice}</p> : null}
      {disposition.error ? <p role="alert">{reviewMessage(disposition.error)}</p> : null}
      {roundAccepted ? (
        <p role="status" className="challenges-board__status">
          This round already has an accepted challenge. Other ideas stay available to review.
        </p>
      ) : null}
      {pagedPinned.length > 0 ? (
        <div className="challenges-board__group">
          <p className="challenges-board__group-label">Pinned</p>
          <ul className="challenges-board__ideas">{pagedPinned.map((item) => renderIdea(item))}</ul>
        </div>
      ) : null}
      {pagedRecommended.length > 0 ? (
        <div className="challenges-board__group">
          <p className="challenges-board__group-label">Recommended</p>
          <ul className="challenges-board__ideas">
            {pagedRecommended.map((item) => renderIdea(item))}
          </ul>
        </div>
      ) : null}
      {pagedRest.length > 0 ? (
        <div className="challenges-board__group">
          {pagedPinned.length > 0 || pagedRecommended.length > 0 ? (
            <p className="challenges-board__group-label">All Challenges</p>
          ) : null}
          <ul className="challenges-board__ideas">{pagedRest.map((item) => renderIdea(item))}</ul>
        </div>
      ) : null}
      <IdeasPager
        page={safeActivityPage}
        pageCount={activityPageCount}
        onPage={(next) => {
          setActivityPage(next);
          if (query.hasNextPage && (next + 1) * ACTIVITY_PAGE_SIZE >= ordered.length) {
            void query.fetchNextPage();
          }
        }}
      />
      {selected && page ? (
        <AcceptDialog
          client={client}
          page={page}
          item={selected.item}
          current={items.find((item) => item.id === selected.item.id)}
          allowed={!!available && !query.isFetching && !roundAccepted}
          onDismiss={() => {
            returnFocus.current = selected.item.id;
            setSelected(null);
          }}
          onAccepted={(result) => {
            setAccepted(result);
            setSelected(null);
            void query.refetch();
          }}
          onReconcile={refresh}
        />
      ) : null}
    </>
  );
}
