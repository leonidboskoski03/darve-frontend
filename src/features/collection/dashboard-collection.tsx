import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Dialog } from '@/design-system/dialog';
import { Button } from '@/design-system/button';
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
import { readAutoStartCollection, type CollectionLaunchConfig } from './launch-config';
import { useCurrentCollection } from './current-query';
import { useDisplayClock } from './use-display-clock';
import { useWakeLock } from './use-wake-lock';
import './collection.css';

const DURATION_OPTIONS = [15, 30] as const;

function providerLabel(provider: string | undefined) {
  if (provider === 'youtube') return 'YouTube';
  if (provider === 'kick') return 'Kick';
  if (provider === 'twitch') return 'Twitch';
  return 'Twitch, Kick, or YouTube';
}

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
    (round.state === 'preparing' || round.state === 'collecting') &&
    round.allowedActions.some((action) => action === 'stop' || action === 'cancel') &&
    !stop.isPending,
  );

  useWakeLock(true);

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
              disabled={stop.isPending}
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
  challengeBlocksStart = false,
  routeState = null,
  onClearRouteState,
  onRoundFinished,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  /** When a challenge is live (funding or awaiting declaration), block a new collection start. */
  challengeBlocksStart?: boolean;
  /** Location state from routes (handoff / auto-start). */
  routeState?: unknown;
  onClearRouteState?: () => void;
  onRoundFinished?: (roundId: string) => void;
}) {
  const [client] = useState(() => createCollectionClient(session));
  const current = useCurrentCollection(client, snapshot.scope);
  const handedOffRoundId =
    routeState &&
    typeof routeState === 'object' &&
    routeState !== null &&
    'startedRoundId' in routeState &&
    typeof (routeState as { startedRoundId?: unknown }).startedRoundId === 'string'
      ? (routeState as { startedRoundId: string }).startedRoundId
      : null;
  const autoStartConfig = readAutoStartCollection(routeState);
  const autoStartArmed = useRef(false);
  const [startedId, setStartedId] = useState<string | null>(handedOffRoundId);
  const [startError, setStartError] = useState<unknown>(null);
  const [duration, setDuration] = useState<(typeof DURATION_OPTIONS)[number]>(() => {
    const seconds = autoStartConfig?.collectionDurationSeconds;
    if (
      typeof seconds === 'number' &&
      DURATION_OPTIONS.includes(seconds as (typeof DURATION_OPTIONS)[number])
    ) {
      return seconds as (typeof DURATION_OPTIONS)[number];
    }
    return 30;
  });
  const [editOpen, setEditOpen] = useState(false);
  const [draftDuration, setDraftDuration] = useState<(typeof DURATION_OPTIONS)[number]>(30);
  const [platform, setPlatform] = useState('Twitch, Kick, or YouTube');
  const liveId = startedId ?? current.data ?? null;
  const startSuspended = !liveId && challengeBlocksStart;

  useEffect(() => {
    if (!handedOffRoundId) return;
    snapshot.scope.queryClient.setQueryData(
      snapshot.scope.key(['collection-current']),
      handedOffRoundId,
    );
    onClearRouteState?.();
  }, [handedOffRoundId, onClearRouteState, snapshot.scope]);

  useEffect(() => {
    let cancelled = false;
    void client.connections(null, snapshot.scope.signal).then((connections) => {
      if (cancelled) return;
      const connection = connections.items[0];
      if (connection) setPlatform(providerLabel(connection.provider));
    });
    return () => {
      cancelled = true;
    };
  }, [client, snapshot.scope.signal]);

  const start = useMutation({
    mutationFn: async (launch?: CollectionLaunchConfig) => {
      if (launch) {
        const attempt = client.prepareStart({
          connectionId: launch.connectionId,
          broadcastId: launch.broadcastId,
          collectionDurationSeconds: launch.collectionDurationSeconds,
          announcementPinMode: launch.announcementPinMode,
          ...(launch.streamerContext ? { streamerContext: launch.streamerContext } : {}),
        });
        return client.start(attempt);
      }
      const connections = await client.connections(null, snapshot.scope.signal);
      const connection = connections.items[0];
      if (!connection) throw new Error('Connect a streaming account before starting.');
      setPlatform(providerLabel(connection.provider));
      const broadcasts = await client.broadcasts(connection.id, null, snapshot.scope.signal);
      const live = broadcasts.items.find((row) => row.status === 'live');
      if (!live) {
        const error = new Error(
          `Go live on ${providerLabel(connection.provider)}, then start collection.`,
        );
        Object.assign(error, { code: 'STREAM_OFFLINE' });
        throw error;
      }
      const attempt = client.prepareStart({
        connectionId: connection.id,
        broadcastId: live.id,
        collectionDurationSeconds: duration,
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
      snapshot.scope.queryClient.setQueryData(
        snapshot.scope.key(['collection-current']),
        read.round.id,
      );
      setStartedId(read.round.id);
      setStartError(null);
      void current.refetch();
    },
    onError: (error) => {
      if (!snapshot.scope.signal.aborted) setStartError(error);
    },
  });

  useEffect(() => {
    if (!autoStartConfig || autoStartArmed.current || liveId || startSuspended) return;
    autoStartArmed.current = true;
    start.mutate(autoStartConfig);
    onClearRouteState?.();
  }, [autoStartConfig, liveId, onClearRouteState, start, startSuspended]);

  const offline =
    startError instanceof Error &&
    ((startError as { code?: string }).code === 'STREAM_OFFLINE' ||
      /go live/i.test(startError.message));

  return (
    <section
      className={
        'dash-panel dash-start' +
        (liveId ? ' is-collecting' : '') +
        (startSuspended ? ' is-suspended' : '')
      }
      aria-labelledby="dash-collection-title"
      aria-live="polite"
    >
      <header className="dash-panel__intro dash-start__intro">
        <div className="dash-start__heading">
          <h2 id="dash-collection-title">
            {liveId ? 'Collecting' : startSuspended ? 'Collection paused' : 'Start collection'}
          </h2>
        </div>
        {liveId || startSuspended ? (
          <p>
            {liveId
              ? 'Ideas from chat appear below when this round finishes. You can stop early anytime.'
              : 'Finish or cancel the current challenge before starting a new collection.'}
          </p>
        ) : null}
      </header>

      {liveId ? (
        <div className="dash-start__launch dash-start__launch--live">
          <DashboardLiveRound
            key={liveId}
            session={session}
            snapshot={snapshot}
            roundId={liveId}
            onFinished={() => {
              setStartedId(null);
              // Keep this round in Recent Activity (same idea list as Collection).
              onRoundFinished?.(liveId);
              void current.refetch();
            }}
          />
        </div>
      ) : (
        <>
          {startSuspended ? (
            <p className="dash-start__status" role="status">
              Start collection is locked while a challenge is active.
            </p>
          ) : null}
          {offline && !startSuspended ? (
            <p className="dash-start__status">
              Stream is offline. Go live on {platform} to start collecting.
            </p>
          ) : null}
          <CollectionProblem error={offline || startSuspended ? null : startError} />
          <div className="dash-start__launch">
            <CollectionLaunchPanel
              mode="idle"
              canStart={!startSuspended && !current.isPending && !start.isPending}
              busy={start.isPending || current.isFetching}
              onStart={() => {
                if (startSuspended) return;
                setStartError(null);
                if (document.activeElement instanceof HTMLElement) {
                  document.activeElement.blur();
                }
                start.mutate();
              }}
            />
          </div>
          {!startSuspended ? (
            <div className="dash-start__settings">
              <p>
                <span>{platform}</span>
                <span aria-hidden="true">·</span>
                <span>Live stream</span>
                <span aria-hidden="true">·</span>
                <span>{duration}s</span>
              </p>
              <button
                type="button"
                className="dash-start__edit"
                onClick={() => {
                  setDraftDuration(duration);
                  setEditOpen(true);
                }}
              >
                Edit
              </button>
            </div>
          ) : null}
        </>
      )}

      {editOpen ? (
        <Dialog
          open
          className="dash-start-edit-sheet"
          title="Collection settings"
          description="Saved settings apply the next time you tap Start collection."
          onDismiss={() => setEditOpen(false)}
        >
          <div className="dash-start-edit">
            <div className="dash-start-edit__block">
              <p className="dash-start-edit__label">Platform</p>
              <p className="dash-start-edit__value">{platform}</p>
            </div>
            <div className="dash-start-edit__block">
              <p className="dash-start-edit__label">Stream</p>
              <p className="dash-start-edit__value">Current live broadcast</p>
            </div>
            <fieldset className="dash-start-edit__block">
              <legend className="dash-start-edit__label">Duration</legend>
              <div className="dash-start-edit__chips" role="group" aria-label="Collection duration">
                {DURATION_OPTIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={
                      'dash-start-edit__chip' + (draftDuration === option ? ' is-selected' : '')
                    }
                    aria-pressed={draftDuration === option}
                    onClick={() => setDraftDuration(option)}
                  >
                    {option}s
                  </button>
                ))}
              </div>
            </fieldset>
            <p className="dash-start-edit__note">
              Full platform and stream picker stays on Challenges when you need it.
            </p>
          </div>
          <div className="collection-dialog-actions">
            <Button tone="secondary" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setDuration(draftDuration);
                setEditOpen(false);
              }}
            >
              Save
            </Button>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}
