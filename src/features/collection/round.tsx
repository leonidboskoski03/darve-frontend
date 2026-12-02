import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { LoadingState } from '@/design-system/loading-state';
import {
  CollectionError,
  type CollectionClient,
  type RoundRead,
  type RoundDto,
  remainingCollectionSeconds,
  roundIsFresh,
  retainNewerRound,
  isCollectionVisible,
} from '@/services/collection/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import { CollectionLaunchPanel } from './launch-panel';
import { CollectionLiveIdeas } from './live-ideas';
import { useDisplayClock } from './use-display-clock';
import { roundReviewMessage } from '@/entities/round-review/index';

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

function failedCopy(round: RoundDto) {
  if (round.closeReason === 'PREPARATION_CANCELLED')
    return 'Preparation was cancelled before collection started.';
  if (round.closeReason === 'CAPACITY_BUSY')
    return 'Processing was busy. Try starting again in a bit.';
  if (round.closeReason === 'TERMS_REQUIRED')
    return 'Review your account terms before trying again.';
  if (
    round.closeReason === 'REAUTHORIZATION_REQUIRED' ||
    round.closeReason === 'PERMISSION_REQUIRED'
  )
    return 'Check your connection permissions, then try again.';
  return 'Preparation ended before collection could start.';
}

export function CollectionRound({
  client,
  snapshot,
  roundId,
  origin,
  onFinished,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  roundId: string;
  origin: string;
  onFinished: () => void;
}) {
  const key = snapshot.scope.key(['collection-round', roundId]);
  const cache = snapshot.scope.queryClient;
  const [confirmation, setConfirmation] = useState<{
    version: number;
    kind: 'stop' | 'cancel';
  } | null>(null);
  const stop = useMutation({
    mutationFn: async (round: RoundDto) => {
      await cache.cancelQueries({ queryKey: key, exact: true });
      return client.stop(round);
    },
    retry: false,
    onSuccess: (read) => {
      cache.setQueryData(key, read);
      setConfirmation(null);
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
    queryFn: async ({ signal }) => {
      const next = await client.round(roundId, signal);
      return retainNewerRound(cache.getQueryData<RoundRead>(key), next);
    },
    retry: false,
    refetchInterval: (state) =>
      isCollectionVisible() &&
      !stop.isPending &&
      !state.state.error &&
      state.state.data &&
      awaitsRoundUpdate(state.state.data.round)
        ? 1000
        : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
  });
  const rejected =
    query.error instanceof CollectionError && [401, 403].includes(query.error.problem.status ?? 0);
  const read = rejected ? undefined : query.data;
  const round = read?.round;
  const { now, visible } = useDisplayClock(
    round?.state === 'preparing' ||
      round?.state === 'collecting' ||
      round?.analysisRetry?.eligibility === 'available',
  );
  const displayNow = read ? Math.max(now, read.receivedAt) : now;
  const fresh = read && visible && roundIsFresh(read, displayNow) && !query.isError;
  const seconds = read && fresh ? remainingCollectionSeconds(read, displayNow) : null;
  const canStop =
    round &&
    fresh &&
    round.allowedActions.some((action) => action === 'stop' || action === 'cancel') &&
    !stop.isPending;
  const reviewState =
    round?.reviewState === 'collecting' && seconds === 0 ? 'closing' : round?.reviewState;
  const retry = round?.analysisRetry;
  const eligibility =
    retry?.eligibility === 'available' &&
    read &&
    Date.parse(read.serverTime) + displayNow - read.receivedAt >= Date.parse(retry.expiresAt)
      ? 'window_passed'
      : retry?.eligibility;
  const changed = confirmation && round && confirmation.version !== round.version;

  // Finished → back to Collection (setup + collected ideas).
  useEffect(() => {
    if (round?.state === 'closed') onFinished();
  }, [round?.state, onFinished]);

  if (query.isPending) return <LoadingState label="Loading collection…" />;
  if (!round)
    return (
      <section className="collection-panel collection-live-panel">
        <h1>Collection unavailable</h1>
        <CollectionProblem error={query.error} />
        <ActionLink className="collection-start" href="/collection">
          Back to start
        </ActionLink>
      </section>
    );

  if (round.state === 'closed') {
    return <LoadingState label="Opening collected ideas…" />;
  }

  if (round.state === 'failed') {
    return (
      <>
        <div className="collection-page-heading">
          <span className="collection-eyebrow">{round.provider} · Collection</span>
          <h1>Couldn’t start</h1>
          <p>{failedCopy(round)}</p>
        </div>
        <section className="collection-panel collection-live-panel">
          <ActionLink className="collection-start" href="/collection">
            Try again
          </ActionLink>
        </section>
      </>
    );
  }

  const preparing = round.state === 'preparing';
  const duration = round.collectionDurationSeconds;
  const remaining = preparing ? null : seconds;
  const canRequestStop = round.allowedActions.some(
    (action) => action === 'stop' || action === 'cancel',
  );

  return (
    <>
      <div className="collection-page-heading">
        <span className="collection-eyebrow">{round.provider} · Live</span>
        <h1>{preparing ? 'Getting ready…' : 'Collecting ideas'}</h1>
        <p>
          {preparing
            ? 'Connecting to your stream. Tell chat to use #darve once the timer starts.'
            : 'Tell chat to send ideas with #darve. New ideas show up beside the timer.'}
        </p>
      </div>

      {!fresh ? (
        <p role="status" className="collection-warning">
          Connection blipped. Collection can keep running — wait a moment before stopping.
        </p>
      ) : null}
      <CollectionProblem error={query.error} />
      <CollectionProblem error={confirmation ? null : stop.error} />
      {reviewState ? (
        <p role="status" className="collection-muted">
          {roundReviewMessage[reviewState]}
        </p>
      ) : null}
      {retry && eligibility === 'available' ? (
        <Button
          busy={retryAnalysis.isPending}
          disabled={retryAnalysis.isPending || query.isError}
          onClick={() => retryAnalysis.mutate(retry.failedGeneration)}
        >
          Retry analysis
        </Button>
      ) : eligibility && eligibility !== 'available' ? (
        <p className="collection-muted">{retryReasons[eligibility]}</p>
      ) : null}
      <CollectionProblem error={retryAnalysis.error} />

      <div className="collection-live-row">
        {!preparing ? (
          <CollectionLiveIdeas origin={origin} scope={snapshot.scope} roundId={roundId} />
        ) : (
          <section className="collection-panel collection-ideas">
            <p className="collection-muted">Almost ready — ideas are not collected yet.</p>
          </section>
        )}
        <CollectionLaunchPanel
          mode="live"
          preparing={preparing}
          remaining={remaining}
          duration={duration}
          canStop={Boolean(canStop && canRequestStop)}
          onStop={() => {
            stop.reset();
            setConfirmation({
              version: round.version,
              kind: preparing ? 'cancel' : 'stop',
            });
          }}
        />
      </div>

      {confirmation ? (
        <Dialog
          open
          title={confirmation.kind === 'cancel' ? 'Cancel preparation?' : 'Stop this collection?'}
          description={
            confirmation.kind === 'cancel'
              ? 'This cancels before collection starts.'
              : 'This ends collection early. You’ll review ideas on Collection next.'
          }
          onDismiss={() => {
            if (!stop.isPending) setConfirmation(null);
          }}
        >
          <CollectionProblem error={stop.error} />
          {changed ? (
            <p role="alert">
              The collection changed. Close this and check status before confirming.
            </p>
          ) : !fresh ? (
            <p role="status">Refresh status before confirming.</p>
          ) : null}
          <div className="collection-dialog-actions">
            <Button
              tone="secondary"
              disabled={stop.isPending}
              onClick={() => setConfirmation(null)}
            >
              Keep going
            </Button>
            <Button
              tone="danger"
              busy={stop.isPending}
              disabled={!!changed || !fresh}
              onClick={() => stop.mutate(round)}
            >
              {confirmation.kind === 'cancel' ? 'Confirm cancel' : 'Confirm stop'}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
