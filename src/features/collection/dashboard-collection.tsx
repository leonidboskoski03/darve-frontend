import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Dialog } from '@/design-system/dialog';
import { Button } from '@/design-system/button';
import { ActionLink } from '@/design-system/action-link';
import {
  createCollectionClient,
  isCollectionVisible,
  remainingCollectionSeconds,
  retainNewerRound,
  roundIsFresh,
  type RoundDto,
  type RoundRead,
} from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import { CollectionLaunchPanel } from './launch-panel';
import { useCurrentCollection } from './current-query';
import { useDisplayClock } from './use-display-clock';
import './collection.css';

function awaitsRoundUpdate(round: RoundDto) {
  if (round.reviewState)
    return ['preparing', 'collecting', 'closing', 'analysing', 'delayed'].includes(
      round.reviewState,
    );
  if (round.state !== 'closed') return round.state !== 'failed';
  return !['succeeded', 'failed', 'empty', 'restricted'].includes(round.analysis?.state ?? '');
}

function DashboardLiveRound({
  session,
  snapshot,
  roundId,
  onFinished,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  roundId: string;
  onFinished: () => void;
}) {
  const [client] = useState(() => createCollectionClient(session));
  const key = snapshot.scope.key(['collection-round', roundId]);
  const cache = snapshot.scope.queryClient;
  const [confirmation, setConfirmation] = useState(false);
  const stop = useMutation({
    mutationFn: async (round: RoundDto) => {
      await cache.cancelQueries({ queryKey: key, exact: true });
      return client.stop(round);
    },
    retry: false,
    onSuccess: (read) => {
      cache.setQueryData(key, read);
      setConfirmation(false);
    },
    onError: () => {
      void cache.invalidateQueries({ queryKey: key, exact: true });
    },
  });
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      retainNewerRound(cache.getQueryData<RoundRead>(key), await client.round(roundId, signal)),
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
  const read = query.data;
  const round = read?.round;
  const { now, visible } = useDisplayClock(
    round?.state === 'preparing' || round?.state === 'collecting',
  );
  const displayNow = read ? Math.max(now, read.receivedAt) : now;
  const fresh = Boolean(read && visible && roundIsFresh(read, displayNow) && !query.isError);
  const seconds = read && fresh ? remainingCollectionSeconds(read, displayNow) : null;
  const preparing = round?.state === 'preparing';
  const canStop = Boolean(
    round &&
    fresh &&
    round.allowedActions.some((action) => action === 'stop' || action === 'cancel') &&
    !stop.isPending,
  );

  useEffect(() => {
    if (round?.state === 'closed' || round?.state === 'failed') onFinished();
  }, [round?.state, onFinished]);

  if (query.isPending || !round) {
    return <p className="dash-start__status">Opening collection…</p>;
  }

  return (
    <>
      <CollectionLaunchPanel
        mode="live"
        preparing={preparing}
        remaining={preparing ? null : seconds}
        duration={round.collectionDurationSeconds}
        canStop={canStop}
        onStop={() => setConfirmation(true)}
      />
      <CollectionProblem error={query.error} />
      <CollectionProblem error={confirmation ? null : stop.error} />
      {confirmation ? (
        <Dialog
          open
          title={preparing ? 'Cancel preparation?' : 'Stop this collection?'}
          description={
            preparing
              ? 'This cancels before collection starts.'
              : 'This ends collection early. You’ll review ideas below.'
          }
          onDismiss={() => {
            if (!stop.isPending) setConfirmation(false);
          }}
        >
          <div className="collection-dialog-actions">
            <Button
              tone="secondary"
              disabled={stop.isPending}
              onClick={() => setConfirmation(false)}
            >
              Keep going
            </Button>
            <Button
              tone="danger"
              busy={stop.isPending}
              disabled={!fresh}
              onClick={() => stop.mutate(round)}
            >
              {preparing ? 'Confirm cancel' : 'Confirm stop'}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

export function DashboardCollection({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const [client] = useState(() => createCollectionClient(session));
  const current = useCurrentCollection(client, snapshot.scope);
  const [startedId, setStartedId] = useState<string | null>(null);
  const [startError, setStartError] = useState<unknown>(null);
  const liveId = startedId ?? current.data ?? null;

  const start = useMutation({
    mutationFn: async () => {
      const connections = await client.connections(null, snapshot.scope.signal);
      const connection =
        connections.items.find((row) => row.provider === 'twitch') ?? connections.items[0];
      if (!connection) throw new Error('Connect a streaming account before starting.');
      const broadcasts = await client.broadcasts(connection.id, null, snapshot.scope.signal);
      const live = broadcasts.items.find((row) => row.status === 'live');
      if (!live) {
        const error = new Error('Go live on Twitch, then start collection.');
        Object.assign(error, { code: 'STREAM_OFFLINE' });
        throw error;
      }
      const attempt = client.prepareStart({
        connectionId: connection.id,
        broadcastId: live.id,
        collectionDurationSeconds: 30,
        announcementPinMode: 'off',
      });
      return client.start(attempt);
    },
    retry: false,
    networkMode: 'always',
    onSuccess: (read) => {
      if (snapshot.scope.signal.aborted) return;
      snapshot.scope.queryClient.setQueryData(
        snapshot.scope.key(['collection-round', read.round.id]),
        read,
      );
      setStartedId(read.round.id);
      setStartError(null);
      void current.refetch();
    },
    onError: (error) => {
      if (!snapshot.scope.signal.aborted) setStartError(error);
    },
  });

  const offline =
    startError instanceof Error &&
    ((startError as { code?: string }).code === 'STREAM_OFFLINE' ||
      /go live/i.test(startError.message));

  return (
    <section
      className="dash-panel dash-start"
      aria-labelledby="dash-collection-title"
      aria-live="polite"
    >
      <header className="dash-panel__intro dash-start__intro">
        <div className="dash-start__heading">
          <h2 id="dash-collection-title">Start collection</h2>
          <ActionLink tone="quiet" className="dash-start__setup" href="/collection">
            Open collection setup
          </ActionLink>
        </div>
        <p>Start a collection so people in Twitch chat can write and send you challenges.</p>
      </header>

      {liveId ? (
        <DashboardLiveRound
          key={liveId}
          session={session}
          snapshot={snapshot}
          roundId={liveId}
          onFinished={() => {
            setStartedId(null);
            void current.refetch();
          }}
        />
      ) : (
        <>
          {offline ? (
            <p className="dash-start__status">
              Stream is offline. Go live on Twitch to start collecting.
            </p>
          ) : null}
          <CollectionProblem error={offline ? null : startError} />
          <div className="dash-start__launch">
            <CollectionLaunchPanel
              mode="idle"
              canStart={!current.isPending && !start.isPending}
              busy={start.isPending || current.isFetching}
              onStart={() => {
                setStartError(null);
                start.mutate();
              }}
            />
          </div>
        </>
      )}
    </section>
  );
}
