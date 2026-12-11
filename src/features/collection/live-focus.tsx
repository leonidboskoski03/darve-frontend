import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { MessageSquare, RotateCcw, Sparkles, Square, Users } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import {
  type CollectionClient,
  type RoundDto,
  type RoundRead,
  isCollectionVisible,
  remainingCollectionSeconds,
  retainNewerRound,
  roundIsFresh,
} from '@/services/collection/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import { launchLabels, providerName } from './launch-labels';
import { LaunchSteps, WorkingDots } from './launch-steps';
import { CollectionLiveIdeas } from './live-ideas';
import { useDisplayClock } from './use-display-clock';

const retryReasons = {
  window_passed: 'The 30-minute analysis retry window has closed.',
  limit_reached: 'This round has used both analysis retries.',
  budget_exhausted: 'The analysis budget has been reached.',
} as const;

function awaitsRoundUpdate(round: RoundDto) {
  if (round.reviewState)
    return ['preparing', 'collecting', 'closing', 'analysing', 'delayed'].includes(
      round.reviewState,
    );
  if (round.state !== 'closed') return round.state !== 'failed';
  return !['succeeded', 'failed', 'empty', 'restricted'].includes(round.analysis?.state ?? '');
}

const failedCopy = (round: RoundDto) =>
  round.closeReason === 'PREPARATION_CANCELLED'
    ? 'You cancelled before collection started. Nothing was collected.'
    : round.closeReason === 'CAPACITY_BUSY'
      ? 'Darve was too busy to start this round. Try again in a minute.'
      : round.closeReason === 'TERMS_REQUIRED'
        ? 'Review your current account terms, then start again.'
        : round.closeReason === 'REAUTHORIZATION_REQUIRED' ||
            round.closeReason === 'PERMISSION_REQUIRED'
          ? 'Your connection needs its permissions renewed before collecting.'
          : 'Preparation ended before collection could start. Check your stream, then try again.';

/** What Darve's ranking does, shown in turn while it works. Describes the steps, not progress. */
const rankingStages = [
  'Reading every idea',
  'Checking each one for safety',
  'Grouping similar ideas',
  'Weighing fun and viewer support',
  'Picking your top 10',
];

/** Ideas orbit a glowing core and get pulled in while the server ranks them. */
function RankingScene() {
  return (
    <div className="rank-scene">
      <div className="rank-scene__stage" aria-hidden="true">
        <span className="rank-scene__halo" />
        <span className="rank-scene__orbit">
          {[0, 1, 2, 3, 4, 5].map((index) => (
            <span
              key={index}
              className="rank-scene__chip"
              style={{ '--i': index } as CSSProperties}
            />
          ))}
        </span>
        <span className="rank-scene__core">
          <Sparkles size={30} />
        </span>
      </div>
      <p className="rank-scene__caption" role="status">
        <span className="sr-only">Darve is ranking the ideas.</span>
        <span className="rank-scene__lines" aria-hidden="true">
          {rankingStages.map((stage, index) => (
            <span key={stage} style={{ '--i': index } as CSSProperties}>
              {stage}
              <WorkingDots />
            </span>
          ))}
        </span>
      </p>
    </div>
  );
}

/** Empty ideas panel: soft slots and one line, so the panel never looks dead. */
function IdeaSlots({ received, ranking }: { received: number; ranking: boolean }) {
  return (
    <div className="idea-slots">
      {[0, 1, 2].map((index) => (
        <span key={index} className="idea-slot" style={{ '--i': index } as CSSProperties}>
          <span />
          <span />
        </span>
      ))}
      <p className="idea-slots__note">
        {ranking
          ? 'Your top ideas land here in a moment'
          : received
            ? `${received} ${received === 1 ? 'idea' : 'ideas'} in. Each shows here after its safety check`
            : 'Listening for #darve ideas in chat'}
        <WorkingDots />
      </p>
    </div>
  );
}

/** Counts up to the latest server number instead of jumping, so new ideas feel alive. */
function Ticker({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [bump, setBump] = useState(false);
  const last = useRef(value);
  useEffect(() => {
    if (value === last.current) return;
    const from = last.current;
    last.current = value;
    setBump(true);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || value < from) {
      setShown(value);
      return;
    }
    const started = performance.now();
    let frame = 0;
    const step = (time: number) => {
      const t = Math.min(1, (time - started) / 600);
      setShown(Math.round(from + (value - from) * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const timer = window.setTimeout(() => setBump(false), 650);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [value]);
  return (
    <strong className="focus-stat__value" data-bump={bump || undefined}>
      {shown}
    </strong>
  );
}

function TimerRing({
  seconds,
  total,
  exact,
}: {
  seconds: number | null;
  total: number;
  /** Server time is fresh; otherwise the ring holds and says so. */
  exact: boolean;
}) {
  const left = seconds ?? total;
  const ratio = Math.max(0, Math.min(1, left / Math.max(1, total)));
  const radius = 92;
  const circumference = 2 * Math.PI * radius;
  const ending = seconds !== null && seconds <= 5;
  return (
    <div
      className="focus-ring"
      data-ending={ending || undefined}
      role="timer"
      aria-label={
        seconds === null ? 'Remaining time unavailable' : `${seconds} seconds left to collect`
      }
    >
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <defs>
          <linearGradient id="focus-ring-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ff4fb8" />
            <stop offset="100%" stopColor="#a00070" />
          </linearGradient>
        </defs>
        <circle className="focus-ring__track" cx="100" cy="100" r={radius} />
        <circle
          className="focus-ring__value"
          cx="100"
          cy="100"
          r={radius}
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - ratio)}
        />
      </svg>
      <div className="focus-ring__label" aria-hidden="true">
        <strong key={seconds ?? 'none'}>{seconds === null ? '—' : seconds}</strong>
        <span>{!exact ? 'reconnecting' : seconds === 0 ? 'closing' : 'seconds left'}</span>
      </div>
    </div>
  );
}

/**
 * The dashboard's full-screen collection: getting ready, the live countdown with incoming
 * ideas, then ranking. Leaves the screen once the ideas are ready to pick (review takes over).
 */
export function LiveFocus({
  client,
  snapshot,
  roundId,
  origin,
  onNew,
  onClose,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  roundId: string;
  origin: string | undefined;
  onNew: () => void;
  /** Back to the Start card without starting again. */
  onClose: () => void;
}) {
  const key = snapshot.scope.key(['collection-round', roundId]);
  const cache = snapshot.scope.queryClient;
  const [confirming, setConfirming] = useState<number | null>(null);
  const stop = useMutation({
    mutationFn: async (round: RoundDto) => {
      await cache.cancelQueries({ queryKey: key, exact: true });
      return client.stop(round);
    },
    retry: false,
    onSuccess: (read) => {
      cache.setQueryData(key, read);
      setConfirming(null);
    },
    onError: () => {
      void cache.invalidateQueries({ queryKey: key, exact: true });
    },
  });
  const retryAnalysis = useMutation({
    mutationFn: (generation: number) => client.retryAnalysis(roundId, generation),
    retry: false,
    onSettled: () => cache.invalidateQueries({ queryKey: key, exact: true }),
  });
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      retainNewerRound(cache.getQueryData<RoundRead>(key), await client.round(roundId, signal)),
    retry: false,
    refetchInterval: (state) =>
      isCollectionVisible() &&
      !stop.isPending &&
      state.state.data &&
      awaitsRoundUpdate(state.state.data.round)
        ? // A failed read keeps retrying quietly; the screen says it is reconnecting.
          state.state.error
          ? 3000
          : 1000
        : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });
  const read = query.data;
  const round = read?.round;
  const { now, visible } = useDisplayClock(
    round?.state === 'preparing' ||
      round?.state === 'collecting' ||
      round?.analysisRetry?.eligibility === 'available',
  );
  const displayNow = read ? Math.max(now, read.receivedAt) : now;
  const fresh = Boolean(read && visible && roundIsFresh(read, displayNow) && !query.isError);
  const seconds = read && fresh ? remainingCollectionSeconds(read, displayNow) : null;

  // "You're live" moment when the server confirms collecting, once per round.
  const [burst, setBurst] = useState(false);
  const wasPreparing = useRef(round?.state === 'preparing');
  useEffect(() => {
    if (round?.state === 'preparing') wasPreparing.current = true;
    if (round?.state === 'collecting' && wasPreparing.current) {
      wasPreparing.current = false;
      setBurst(true);
      const timer = window.setTimeout(() => setBurst(false), 1600);
      return () => window.clearTimeout(timer);
    }
  }, [round?.state]);

  if (!round) {
    return (
      <section className="focus" aria-label="Collection">
        {query.isError ? (
          <div className="focus-message">
            <h2>Collection unavailable</h2>
            <CollectionProblem error={query.error} />
            <span className="focus-actions">
              <Button tone="quiet" onClick={onClose}>
                Back to dashboard
              </Button>
              <Button tone="secondary" busy={query.isFetching} onClick={() => void query.refetch()}>
                Check again
              </Button>
            </span>
          </div>
        ) : (
          <LaunchSteps
            title="Opening your collection"
            lead="Reading the round from the server…"
            steps={[{ id: 'read', label: 'Loading collection', state: 'active' }]}
          />
        )}
      </section>
    );
  }

  const name = providerName(round.provider);
  const labels = launchLabels(round.provider);
  const canStop =
    round.allowedActions.some((action) => action === 'stop' || action === 'cancel') &&
    fresh &&
    !stop.isPending;
  const stopLabel = round.state === 'preparing' ? 'Cancel' : 'Stop early';
  const changed = confirming !== null && confirming !== round.version;
  const delay = round.streamDelaySeconds ?? 0;
  const review =
    round.reviewState === 'collecting' && seconds === 0 ? 'closing' : round.reviewState;
  const retry = round.analysisRetry;
  const eligibility =
    retry?.eligibility === 'available' &&
    read &&
    Date.parse(read.serverTime) + displayNow - read.receivedAt >= Date.parse(retry.expiresAt)
      ? 'window_passed'
      : retry?.eligibility;

  const header = (
    <header className="focus__head">
      <div className="focus__title">
        <span className="focus-badge" data-state={round.state}>
          <span aria-hidden="true" />
          {round.state === 'collecting' ? `Live on ${name}` : name}
        </span>
        <h2>
          {round.state === 'preparing'
            ? 'Getting ready'
            : round.state === 'collecting' && seconds !== 0
              ? 'Collecting ideas'
              : round.state === 'failed'
                ? round.closeReason === 'PREPARATION_CANCELLED'
                  ? 'Collection cancelled'
                  : 'Collection could not start'
                : 'Ranking ideas'}
        </h2>
      </div>
      {round.allowedActions.some((action) => action === 'stop' || action === 'cancel') ? (
        <Button
          tone="danger"
          className="focus__stop"
          disabled={!canStop}
          onClick={() => {
            stop.reset();
            setConfirming(round.version);
          }}
        >
          <Square size={14} aria-hidden="true" />
          {stopLabel}
        </Button>
      ) : null}
    </header>
  );

  const reconnecting =
    !fresh && (round.state === 'preparing' || round.state === 'collecting') ? (
      <p className="focus-note" role="status">
        Reconnecting to the server… Your collection keeps running there.
      </p>
    ) : null;

  let body;
  if (round.state === 'preparing') {
    body = (
      <LaunchSteps
        title="Connecting to your chat"
        lead={
          round.preparation?.reason === 'capacity_wait'
            ? 'Darve is reserving room for your round. Collection starts by itself.'
            : 'Darve is attaching its chat reader to your stream. Collection starts by itself.'
        }
        steps={[
          { id: 'account', label: labels.account, state: 'done' },
          { id: 'stream', label: labels.stream, state: 'done' },
          {
            id: 'start',
            label: labels.start,
            state: 'done',
            detail: `${round.collectionDurationSeconds}s round`,
          },
          {
            id: 'chat',
            label: labels.chat,
            state: 'active',
            detail: 'Waiting for the server to confirm the chat reader',
          },
        ]}
      />
    );
  } else if (round.state === 'failed') {
    body = (
      <div className="focus-message">
        <p>{failedCopy(round)}</p>
        <span className="focus-actions">
          <Button tone="quiet" onClick={onClose}>
            Back to dashboard
          </Button>
          <Button onClick={onNew}>
            <RotateCcw size={15} aria-hidden="true" />
            Start again
          </Button>
        </span>
      </div>
    );
  } else {
    const collecting = round.state === 'collecting' && seconds !== 0;
    const settled = review === 'empty' || review === 'analysis_failed' || review === 'restricted';
    body = (
      <div className="focus__grid" data-phase={collecting ? 'collecting' : 'ranking'}>
        <div className="focus__clock">
          <div className="focus__dial">
            <div className="focus-stat">
              <MessageSquare size={17} aria-hidden="true" />
              <Ticker value={round.counts.admittedSubmissions} />
              <span>ideas received</span>
            </div>
            {collecting ? (
              <TimerRing seconds={seconds} total={round.collectionDurationSeconds} exact={fresh} />
            ) : settled ? (
              <span className="focus__dial-gap" />
            ) : (
              <RankingScene />
            )}
            <div className="focus-stat">
              <Users size={17} aria-hidden="true" />
              <Ticker value={round.counts.distinctSubmitters} />
              <span>viewers</span>
            </div>
          </div>
          <p className="focus__caption" role="status">
            {collecting ? (
              <>
                Chat is sending ideas with #darve
                <WorkingDots />
              </>
            ) : review === 'delayed' ? (
              'Ranking is taking longer than usual. Hang tight.'
            ) : review === 'empty' ? (
              'No eligible ideas came in this round.'
            ) : review === 'analysis_failed' ? (
              'Ranking could not finish.'
            ) : review === 'restricted' ? (
              'This round’s ideas are restricted.'
            ) : (
              'Collection closed. Darve’s AI is ranking the ideas.'
            )}
          </p>
          <div className="focus__chips">
            <span>{round.collectionDurationSeconds}s round</span>
            {delay ? <span>Viewers +{delay}s delay</span> : null}
            {round.announcementPinMode === 'replace_existing' ? <span>Pin replaces</span> : null}
          </div>
          {reconnecting}
          {retry && eligibility === 'available' ? (
            <Button
              busy={retryAnalysis.isPending}
              disabled={retryAnalysis.isPending || query.isError}
              onClick={() => retryAnalysis.mutate(retry.failedGeneration)}
            >
              Retry ranking
            </Button>
          ) : eligibility && eligibility !== 'available' ? (
            <p className="focus-note">{retryReasons[eligibility]}</p>
          ) : null}
          <CollectionProblem error={retryAnalysis.error} />
          {review === 'empty' || review === 'analysis_failed' || review === 'restricted' ? (
            <span className="focus-actions">
              <Button tone="quiet" onClick={onClose}>
                Back to dashboard
              </Button>
              <Button tone="secondary" onClick={onNew}>
                Start a new collection
              </Button>
            </span>
          ) : null}
        </div>
        {origin ? (
          <CollectionLiveIdeas
            origin={origin}
            scope={snapshot.scope}
            roundId={round.id}
            showStatus={false}
            reviewLink={false}
            placeholder={
              settled ? null : (
                <IdeaSlots received={round.counts.admittedSubmissions} ranking={!collecting} />
              )
            }
          />
        ) : null}
      </div>
    );
  }

  return (
    <section className="focus" data-state={round.state} aria-label="Collection">
      {header}
      {round.state === 'preparing' ? reconnecting : null}
      <CollectionProblem error={confirming !== null ? null : stop.error} />
      <div className="focus__body">{body}</div>
      {burst ? (
        <div className="focus-burst" role="status">
          <i className="focus-burst__ring" aria-hidden="true" />
          <i className="focus-burst__ring" aria-hidden="true" />
          <i className="focus-burst__ring" aria-hidden="true" />
          <span>You're live</span>
          <small>Chat can send ideas now</small>
        </div>
      ) : null}
      {confirming !== null ? (
        <Dialog
          open
          title={round.state === 'preparing' ? 'Cancel this collection?' : 'Stop collecting now?'}
          description={
            round.state === 'preparing'
              ? 'Collection has not started yet, so nothing is lost.'
              : 'Chat stops sending ideas now. Darve ranks the ideas already in.'
          }
          onDismiss={() => {
            if (!stop.isPending) setConfirming(null);
          }}
        >
          <CollectionProblem error={stop.error} />
          {changed ? (
            <p role="alert">The collection just changed. Close this and check it first.</p>
          ) : !fresh ? (
            <p role="status">Reconnecting… wait a moment before confirming.</p>
          ) : null}
          <div className="collection-dialog-actions">
            <Button tone="secondary" disabled={stop.isPending} onClick={() => setConfirming(null)}>
              Keep collecting
            </Button>
            <Button
              tone="danger"
              busy={stop.isPending}
              disabled={changed || !fresh}
              onClick={() => stop.mutate(round)}
            >
              {round.state === 'preparing' ? 'Cancel collection' : 'Stop now'}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}
