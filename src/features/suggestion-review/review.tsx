import { ContentState } from '@/design-system/content-state';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { Pin, X, RotateCcw, Lightbulb, Sparkles, UserRound, RefreshCw } from 'lucide-react';
import { IconButton } from '@/design-system/icon-button';
import { Button } from '@/design-system/button';
import { SegmentedControl } from '@/design-system/segmented-control';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import {
  createSuggestionClient,
  reviewMessage,
  type Suggestion,
  type AcceptanceIdea,
  type UncertainIdea,
  type ReviewPage,
  type AcceptedChallenge,
} from '@/services/suggestions/index';
import { Credits } from './credits';
import { NeedsYourCall } from './needs-your-call';
import { AcceptDialog } from './accept-dialog';
import { ChallengeStatus } from './challenge';
import { AcceptanceStatus } from './acceptance-status';
import { RoundChatStatus } from './chat-status';
import { PickBoard } from './pick-board';
import './review.css';

const ideaFilterOptions = [
  { value: 'all', label: 'All safe' },
  { value: 'recommended', label: 'Recommended' },
  { value: 'pinned', label: 'Pinned' },
  { value: 'dismissed', label: 'Dismissed' },
] as const;
export type ReviewFilter = 'all' | 'recommended' | 'pinned' | 'dismissed';
const states: Record<string, string> = {
  pending: 'Ideas are waiting for analysis.',
  queued: 'Analysis is queued.',
  running: 'Ideas are being analyzed.',
  empty: 'No eligible ideas were collected.',
  failed: 'Analysis could not finish.',
  restricted: 'These source ideas are restricted.',
};
export function SuggestionReview({
  session,
  snapshot,
  roundId,
  filter,
  onFilter,
  embedded = false,
  onAccepted: notifyAccepted,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  roundId: string;
  filter: ReviewFilter;
  onFilter: (value: ReviewFilter) => void;
  /** Rendered inside the dashboard stage: heading level drops and the back link goes. */
  embedded?: boolean;
  /** Called once a challenge is accepted, so the host can refresh what depends on it. */
  onAccepted?: () => void;
}) {
  const Title = embedded ? 'h2' : 'h1';
  const Section = embedded ? 'h3' : 'h2';
  const Item = embedded ? 'h4' : 'h3';
  const client = useMemo(() => createSuggestionClient(session), [session]);
  const key = snapshot.scope.key(['suggestions', roundId]);
  const cache = snapshot.scope.queryClient;
  const [listNotice, setListNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ item: AcceptanceIdea; page: ReviewPage } | null>(null);
  const [accepted, setAccepted] = useState<Pick<
    AcceptedChallenge,
    'id' | 'roundId' | 'suggestionId' | 'display' | 'chat'
  > | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const returnFocus = useRef<string | null>(null);
  useEffect(() => {
    if (selected || !returnFocus.current) return;
    const target = triggers.current.get(returnFocus.current);
    (target?.isConnected && !target.disabled ? target : heading.current)?.focus();
    returnFocus.current = null;
  }, [selected]);
  const query = useInfiniteQuery({
    queryKey: key,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => client.page(roundId, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (state) =>
      state.state.error
        ? false
        : state.state.data?.pages.some((page) =>
              page.items.some((item) => item.reasonDetails?.pending),
            ) ||
            ['pending', 'queued', 'running'].includes(
              state.state.data?.pages[0]?.analysis?.state ?? '',
            )
          ? 2000
          : false,
    refetchIntervalInBackground: false,
  });
  const pages = query.data?.pages ?? [],
    first = pages[0];
  const mixed = pages.some(
    (page) =>
      page.resultVersion !== first?.resultVersion ||
      page.analysis?.analysisRunId !== first?.analysis?.analysisRunId ||
      page.analysis?.snapshotVersion !== first?.analysis?.snapshotVersion,
  );
  const rows = new Map<string, Suggestion>();
  for (const page of pages)
    for (const item of page.items)
      if ((rows.get(item.id)?.version ?? 0) <= item.version) rows.set(item.id, item);
  const items = [...rows.values()].sort((a, b) => a.rank - b.rank);
  const page = first ? { ...first, items } : null;
  const refresh = async () => {
    await cache.cancelQueries({ queryKey: key, exact: true });
    await cache.resetQueries({ queryKey: key, exact: true });
    await cache.invalidateQueries({
      queryKey: snapshot.scope.key(['uncertain-ideas', roundId]),
      exact: true,
    });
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
          ? `Idea ${data.rank} pinned to the top of this list.`
          : data.dismissed
            ? `Idea ${data.rank} dismissed and moved to the bottom.`
            : `Idea ${data.rank} restored to its ranked place.`,
      ),
    onSettled: () => query.refetch(),
  });
  const available = !mixed && !query.isError && first?.analysis?.state === 'succeeded';
  const uncertain = useQuery({
    queryKey: snapshot.scope.key(['uncertain-ideas', roundId]),
    enabled: available,
    queryFn: ({ signal }) => client.uncertain(roundId, signal),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const privateItems =
    uncertain.data && uncertain.data.resultVersion === first?.resultVersion
      ? uncertain.data.items
      : [];
  const decision = useMutation({
    mutationFn: ({ item, action }: { item: UncertainIdea; action: 'allow' | 'skip' }) =>
      client.decide(item, action),
    retry: false,
    onSettled: () => uncertain.refetch(),
  });
  const canAct = available && !query.isFetching && !disposition.isPending && !decision.isPending;
  const roundAccepted =
    privateItems.some((item) => item.selectedChallengeId !== null) ||
    items.some((item) => item.selectedChallengeId !== null) ||
    accepted !== null;
  // Pinned ideas stay on top and dismissed ones sink, keeping rank order within
  // each group (stable sort), so the list visibly reflects each action.
  const weight = (item: Suggestion) => (item.pinned ? 0 : item.dismissed ? 2 : 1);
  const shown = items
    .filter(
      (item) =>
        filter === 'all' ||
        (filter === 'recommended'
          ? item.isRecommended
          : filter === 'pinned'
            ? item.pinned
            : item.dismissed),
    )
    .sort((a, b) => weight(a) - weight(b));
  const onAccepted = (result: AcceptedChallenge) => {
    setAccepted(result);
    setSelected(null);
    notifyAccepted?.();
    void query.refetch();
    void uncertain.refetch();
  };
  const chatItem = [...items, ...privateItems].find((item) => item.selectedChallengeId !== null);
  // Up to four recommended ideas get cards; everything else is a compact list.
  const featured =
    filter === 'all' || filter === 'recommended'
      ? shown.filter((item) => item.isRecommended && !item.dismissed).slice(0, 4)
      : [];
  const rest = shown.filter((item) => !featured.includes(item));
  const authorLine = (item: Suggestion) => {
    const name = item.authors[0]?.displayName ?? 'Unnamed viewer';
    return item.authors.length > 1 ? `${name} +${item.authors.length - 1} more` : name;
  };
  const renderReason = (item: Suggestion) =>
    item.reasonDetails ? (
      <div
        className={
          'review-summary review-reason' +
          (item.reasonDetails.reasonSource === 'fallback' ? ' review-muted' : '')
        }
      >
        <p>{item.reasonDetails.interpretation}</p>
        <p>
          <span className="review-summary-label">
            {item.reasonDetails.reasonSource === 'fallback' ? 'Auto summary' : 'Why this idea'}
          </span>
          {' · '}
          {item.reasonDetails.reason}
        </p>
      </div>
    ) : item.creativityExplanation ? (
      <p className="review-reason review-muted">Why recommended: {item.creativityExplanation}</p>
    ) : item.description ? (
      <p className="review-reason review-muted">{item.description}</p>
    ) : null;
  const renderAccept = (item: Suggestion, wide: boolean) =>
    item.selectedChallengeId ? (
      <Button
        tone="secondary"
        className={wide ? 'review-accept' : undefined}
        onClick={() =>
          setAccepted((previous) =>
            previous?.id === item.selectedChallengeId
              ? previous
              : { id: item.selectedChallengeId!, roundId, suggestionId: item.id },
          )
        }
      >
        View accepted challenge
      </Button>
    ) : (
      <Button
        ref={(node) => {
          if (node) triggers.current.set(item.id, node);
          else triggers.current.delete(item.id);
        }}
        tone={wide ? 'primary' : 'secondary'}
        className={wide ? 'review-accept' : undefined}
        disabled={!canAct || roundAccepted || item.dismissed}
        onClick={() => {
          if (page) setSelected({ item, page });
        }}
      >
        Accept idea {item.rank}
      </Button>
    );
  const renderTools = (item: Suggestion) => (
    <span className="review-tools">
      <IconButton
        label={`${item.pinned ? 'Unpin' : 'Pin'} idea ${item.rank}`}
        aria-pressed={item.pinned}
        disabled={!canAct || selected !== null}
        onClick={() => disposition.mutate({ item, pinned: !item.pinned, dismissed: false })}
      >
        <Pin size={15} aria-hidden="true" />
      </IconButton>
      <IconButton
        label={`${item.dismissed ? 'Restore' : 'Dismiss'} idea ${item.rank}`}
        disabled={!canAct || selected !== null}
        onClick={() => disposition.mutate({ item, pinned: false, dismissed: !item.dismissed })}
      >
        {item.dismissed ? (
          <RotateCcw size={15} aria-hidden="true" />
        ) : (
          <X size={15} aria-hidden="true" />
        )}
      </IconButton>
    </span>
  );
  const notices = (
    <>
      {roundAccepted && !embedded && (
        <p role="status">
          This round already has an accepted challenge. Its other ideas remain available for review.
        </p>
      )}
      {listNotice && !disposition.error && (
        <p role="status" className={embedded ? 'pick-notice' : undefined}>
          {listNotice}
        </p>
      )}
      {disposition.error && (
        <p role="alert">
          {reviewMessage(disposition.error)} Review the refreshed state before another action.
        </p>
      )}
    </>
  );
  const needsCall = (
    <>
      {uncertain.isPending ? (
        <p role="status">Loading your private review…</p>
      ) : uncertain.error ? (
        <p role="alert">{reviewMessage(uncertain.error)}</p>
      ) : null}
      {decision.error ? (
        <p role="alert">
          {reviewMessage(decision.error)} Refresh the private review before another decision.
        </p>
      ) : null}
      <NeedsYourCall
        items={privateItems}
        busy={!canAct || decision.isPending || uncertain.isFetching || selected !== null}
        canSelect={!roundAccepted}
        onView={(item) =>
          setAccepted({ id: item.selectedChallengeId!, roundId, suggestionId: item.id })
        }
        onDecision={(item, action) => decision.mutate({ item, action })}
        onUse={(item) => {
          if (page) setSelected({ item, page });
        }}
      />
    </>
  );
  return (
    <>
      {embedded ? null : (
        <>
          <div className="review-heading">
            <span className="review-eyebrow">Your stream · Your choice</span>
            <Title ref={heading} tabIndex={-1}>
              {embedded ? 'Pick your next challenge' : 'Review viewer ideas'}
            </Title>
            <p>
              Choose one idea from this round. Other ideas and challenges from other rounds are
              kept.
            </p>
          </div>
          <div className="review-toolbar">
            {embedded ? null : (
              <a href={`/collection/${encodeURIComponent(roundId)}`}>Back to collection status</a>
            )}
            <IconButton
              label="Refresh results"
              busy={query.isFetching}
              disabled={disposition.isPending || selected !== null}
              onClick={() => {
                disposition.reset();
                void refresh();
              }}
            >
              <RefreshCw size={16} aria-hidden="true" />
            </IconButton>
          </div>
        </>
      )}
      {query.isPending ? (
        <p role="status">Loading review…</p>
      ) : query.isError ? (
        <p role="alert">{reviewMessage(query.error)}</p>
      ) : mixed ? (
        <p role="alert">
          The publication changed between pages. Refresh results before continuing.
        </p>
      ) : !available ? (
        <section className="review-panel">
          <h2>Collection results</h2>
          <p role="status">
            {states[first?.analysis?.state ?? ''] ??
              'No published review is available yet. Check collection status.'}
          </p>
          {first?.analysis?.progress && (
            <p>
              Stage: {first.analysis.progress.stage}. Prepared{' '}
              {first.analysis.progress.preparedSourceCount} of {first.analysis.progress.sourceCount}{' '}
              sources.
            </p>
          )}
        </section>
      ) : (
        <>
          {embedded ? null : (
            <div className="review-results-head">
              <Section>Collection results</Section>
              <p>
                {first.totalSafeCount} challenge ideas · {first.recommendedCount} recommended
                {first.uncertainCount ? ` · ${first.uncertainCount} need your call below` : ''}
                {first.excludedCount ? ` · ${first.excludedCount} filtered out` : ''}
              </p>
            </div>
          )}
          {first.analysis?.contextTruncated && (
            <p role="status">Some stream context was truncated during analysis.</p>
          )}
          {first.analysis?.equivalenceBoundReached && (
            <p role="status">
              Grouping reached its analysis bound; similar ideas may remain separate.
            </p>
          )}
          {embedded ? null : notices}
          {embedded ? (
            <PickBoard
              headingRef={heading}
              ideas={shown}
              total={first.totalSafeCount}
              recommended={first.recommendedCount}
              filter={filter}
              onFilter={onFilter}
              locked={!canAct || selected !== null}
              roundAccepted={roundAccepted}
              notices={notices}
              tools={renderTools}
              onAccept={(item) => {
                if (page) setSelected({ item, page });
              }}
              onView={(item) =>
                setAccepted((previous) =>
                  previous?.id === item.selectedChallengeId
                    ? previous
                    : { id: item.selectedChallengeId!, roundId, suggestionId: item.id },
                )
              }
              more={
                <>
                  {query.hasNextPage && (
                    <Button
                      tone="quiet"
                      busy={query.isFetchingNextPage}
                      disabled={selected !== null || disposition.isPending}
                      onClick={() => {
                        void query.fetchNextPage();
                      }}
                    >
                      Load more ideas
                    </Button>
                  )}
                  {needsCall}
                </>
              }
            />
          ) : (
            <>
              <section className="review-ideas" aria-label="Viewer ideas">
                {featured.length ? (
                  <section className="review-featured" aria-labelledby="review-featured-title">
                    <Section id="review-featured-title">
                      <Sparkles size={16} aria-hidden="true" />
                      Recommended by Darve
                    </Section>
                    <div className="review-cards">
                      {featured.map((item, index) => (
                        <article
                          className={'review-card' + (index === 0 ? ' review-card--top' : '')}
                          key={item.id}
                          aria-label={`Idea ${item.rank}`}
                        >
                          <div className="review-card__top">
                            <span className="review-eyebrow">
                              {index === 0 ? 'Top recommendation' : 'Recommended'}
                              {item.pinned ? ' · Pinned' : ''}
                            </span>
                            {renderTools(item)}
                          </div>
                          <Item>{item.text}</Item>
                          {renderReason(item)}
                          <p className="review-author">
                            <UserRound size={14} aria-hidden="true" />
                            {authorLine(item)}
                          </p>
                          <Credits item={item} />
                          {renderAccept(item, true)}
                        </article>
                      ))}
                    </div>
                  </section>
                ) : null}
                <section className="review-all" aria-labelledby="review-all-title">
                  <div className="review-all__head">
                    <Section id="review-all-title">
                      {filter === 'all' && featured.length ? 'More ideas' : 'Ideas'} ({rest.length})
                    </Section>
                    <nav className="review-filters" aria-label="Idea filters">
                      <SegmentedControl
                        label="Show ideas"
                        options={ideaFilterOptions}
                        value={filter}
                        onChange={onFilter}
                      />
                    </nav>
                  </div>
                  <div className="review-list">
                    {rest.length === 0 && !featured.length ? (
                      <ContentState kind="empty" title="No matching ideas" icon={Lightbulb} compact>
                        Try another filter, or load more ideas.
                      </ContentState>
                    ) : (
                      rest.map((item) => (
                        <article
                          className={'review-row' + (item.dismissed ? ' is-dismissed' : '')}
                          key={item.id}
                          aria-label={`Idea ${item.rank}`}
                        >
                          <span className="review-row__rank" aria-hidden="true">
                            {item.rank}.
                          </span>
                          <div className="review-row__body">
                            <span className="review-eyebrow">
                              Idea {item.rank}
                              {item.isRecommended ? ' · Recommended' : ''}
                              {item.pinned ? ' · Pinned' : ''}
                              {item.dismissed ? ' · Dismissed' : ''}
                            </span>
                            <Item>{item.text}</Item>
                            {renderReason(item)}
                            <p className="review-author">
                              <UserRound size={14} aria-hidden="true" />
                              {authorLine(item)}
                            </p>
                            <Credits item={item} />
                          </div>
                          <div className="review-actions">
                            {renderAccept(item, false)}
                            {renderTools(item)}
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                  <p className="review-muted">
                    {items.length} of {first.totalSafeCount} safe ideas loaded. {shown.length} match
                    this filter in these pages.
                  </p>
                  {query.hasNextPage && (
                    <Button
                      tone="secondary"
                      busy={query.isFetchingNextPage}
                      disabled={selected !== null || disposition.isPending}
                      onClick={() => {
                        void query.fetchNextPage();
                      }}
                    >
                      Load more ideas
                    </Button>
                  )}
                </section>
              </section>
              {needsCall}
            </>
          )}
        </>
      )}
      {accepted && (
        <AcceptanceStatus
          key={`acceptance:${accepted.id}`}
          accepted={{ ...accepted, chat: undefined }}
          client={client}
          session={session}
        />
      )}
      {/* On the dashboard pick screen the chat status matters once a challenge is picked. */}
      {available && (!embedded || chatItem) && (
        <RoundChatStatus
          client={client}
          roundId={roundId}
          {...(chatItem ? { item: chatItem } : {})}
        />
      )}
      {accepted && available && (
        <ChallengeStatus
          key={`challenge:${accepted.id}`}
          client={client}
          snapshot={snapshot}
          id={accepted.id}
          roundId={roundId}
          suggestionId={accepted.suggestionId}
        />
      )}
      {selected && (
        <AcceptDialog
          client={client}
          page={selected.page}
          item={selected.item}
          current={
            available
              ? [...items, ...privateItems].find((item) => item.id === selected.item.id)
              : undefined
          }
          allowed={
            !!available && !mixed && !query.isFetching && !uncertain.isFetching && !roundAccepted
          }
          onDismiss={() => {
            returnFocus.current = selected.item.id;
            setSelected(null);
          }}
          onAccepted={onAccepted}
          onReconcile={refresh}
          session={session}
        />
      )}
    </>
  );
}
