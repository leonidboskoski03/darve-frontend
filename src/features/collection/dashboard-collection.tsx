import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, SlidersHorizontal } from 'lucide-react';
import { Dialog } from '@/design-system/dialog';
import { Button } from '@/design-system/button';
import { ProviderMark } from '@/design-system/provider-mark';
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

const PLATFORM_OPTIONS = [
  { id: 'twitch', label: 'Twitch' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'kick', label: 'Kick' },
] as const;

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
  const [duration, setDuration] = useState(() => {
    const seconds = autoStartConfig?.collectionDurationSeconds;
    if (typeof seconds === 'number' && Number.isFinite(seconds)) {
      return Math.min(60, Math.max(0, Math.round(seconds)));
    }
    return 30;
  });
  const [streamDelay, setStreamDelay] = useState(0);
  const [streamContext, setStreamContext] = useState('');
  const [replacePin, setReplacePin] = useState(false);
  const [platformId, setPlatformId] = useState<(typeof PLATFORM_OPTIONS)[number]['id']>('twitch');
  const [editOpen, setEditOpen] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [draftDuration, setDraftDuration] = useState(30);
  const [draftDelay, setDraftDelay] = useState(0);
  const [draftContext, setDraftContext] = useState('');
  const [draftReplacePin, setDraftReplacePin] = useState(false);
  const [draftPlatformId, setDraftPlatformId] =
    useState<(typeof PLATFORM_OPTIONS)[number]['id']>('twitch');
  const [platform, setPlatform] = useState('Twitch');
  const liveId = startedId ?? current.data ?? null;
  const startSuspended = !liveId && challengeBlocksStart;
  const draftDurationProgress = `${(draftDuration / 60) * 100}%`;

  function openSettings() {
    setDraftDuration(duration);
    setDraftDelay(streamDelay);
    setDraftContext(streamContext);
    setDraftReplacePin(replacePin);
    setDraftPlatformId(platformId);
    setEditOpen(true);
  }

  function saveSettings() {
    const nextDuration = Math.min(60, Math.max(0, Math.round(draftDuration)));
    const nextDelay = Math.min(
      30,
      Math.max(0, Math.round(Number.isFinite(draftDelay) ? draftDelay : 0)),
    );
    setDuration(nextDuration);
    setStreamDelay(nextDelay);
    setStreamContext(draftContext.trim());
    setReplacePin(draftReplacePin);
    setPlatformId(draftPlatformId);
    setPlatform(providerLabel(draftPlatformId));
    setEditOpen(false);
    setSaveToast(true);
  }

  useEffect(() => {
    if (!saveToast) return;
    const id = window.setTimeout(() => setSaveToast(false), 2400);
    return () => window.clearTimeout(id);
  }, [saveToast]);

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
      if (connection) {
        const id = connection.provider;
        if (id === 'twitch' || id === 'youtube' || id === 'kick') {
          setPlatformId(id);
          setDraftPlatformId(id);
        }
        setPlatform(providerLabel(connection.provider));
      }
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
        announcementPinMode: replacePin ? 'replace_existing' : 'off',
        ...(streamContext.trim() ? { streamerContext: streamContext.trim() } : {}),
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
          {!liveId && !startSuspended ? (
            <button
              type="button"
              className="dash-start__setup"
              aria-label="Stream settings"
              title="Stream settings"
              onClick={openSettings}
            >
              <SlidersHorizontal size={14} aria-hidden="true" strokeWidth={1.6} />
            </button>
          ) : null}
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
        </>
      )}

      {editOpen ? (
        <Dialog
          open
          className="dash-start-edit-sheet"
          title="Stream settings"
          description="Tune the next collection. Start stays on the dashboard."
          onDismiss={() => setEditOpen(false)}
        >
          <form
            className="dash-start-edit"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              saveSettings();
            }}
          >
            <fieldset className="dash-start-edit__block">
              <legend className="dash-start-edit__label">Platform</legend>
              <div className="dash-start-edit__platforms" role="radiogroup" aria-label="Platform">
                {PLATFORM_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={
                      'dash-start-edit__platform' +
                      (draftPlatformId === option.id ? ' is-selected' : '')
                    }
                    aria-pressed={draftPlatformId === option.id}
                    onClick={() => setDraftPlatformId(option.id)}
                  >
                    <span className={'dash-start-edit__platform-icon is-' + option.id}>
                      <ProviderMark provider={option.id} size={18} />
                    </span>
                    <span className="dash-start-edit__platform-name">{option.label}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="dash-start-edit__block">
              <p className="dash-start-edit__label">Stream</p>
              <p className="dash-start-edit__value dash-start-edit__value--soft">
                Uses your current live broadcast
              </p>
            </div>

            <div className="dash-start-edit__block">
              <div className="dash-start-edit__row-head">
                <p className="dash-start-edit__label">Round length</p>
                <output className="dash-start-edit__badge" htmlFor="dash-round-length">
                  {draftDuration}
                  <span>s</span>
                </output>
              </div>
              <label htmlFor="dash-round-length" className="sr-only">
                Round length in seconds
              </label>
              <input
                id="dash-round-length"
                className="dash-start-edit__range"
                type="range"
                min={0}
                max={60}
                step={1}
                value={draftDuration}
                style={{ ['--range-progress' as string]: draftDurationProgress }}
                onChange={(event) => setDraftDuration(Number(event.target.value))}
              />
              <div className="dash-start-edit__range-labels" aria-hidden="true">
                <span>0s</span>
                <span>30s</span>
                <span>60s</span>
              </div>
            </div>

            <div className="dash-start-edit__grid">
              <label className="ds-field dash-start-edit__field" htmlFor="dash-stream-delay">
                <span className="ds-field__label">Stream delay</span>
                <div className="dash-start-edit__delay">
                  <input
                    id="dash-stream-delay"
                    className="ds-input"
                    type="number"
                    min={0}
                    max={30}
                    step={1}
                    value={Number.isNaN(draftDelay) ? '' : draftDelay}
                    onChange={(event) => setDraftDelay(event.target.valueAsNumber)}
                  />
                  <span aria-hidden="true">sec</span>
                </div>
              </label>

              <label className="ds-field dash-start-edit__field" htmlFor="dash-stream-context">
                <span className="ds-field__label">
                  Stream context
                  <span className="dash-start-edit__optional">Optional</span>
                </span>
                <input
                  id="dash-stream-context"
                  className="ds-input"
                  type="text"
                  maxLength={1000}
                  value={draftContext}
                  onChange={(event) => setDraftContext(event.target.value)}
                  placeholder="What you’re streaming right now"
                />
              </label>
            </div>

            {draftPlatformId === 'twitch' ? (
              <label className="dash-start-edit__check">
                <input
                  type="checkbox"
                  checked={draftReplacePin}
                  onChange={(event) => setDraftReplacePin(event.target.checked)}
                />
                <span>Replace an existing pinned chat message</span>
              </label>
            ) : null}

            <div className="dash-start-edit__actions">
              <Button type="button" tone="secondary" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="dash-start-edit__save">
                Save changes
              </Button>
            </div>
          </form>
        </Dialog>
      ) : null}

      {saveToast ? (
        <div className="ds-toast dash-start-toast" role="status" aria-live="polite">
          <span className="dash-start-toast__icon" aria-hidden="true">
            <Check size={16} strokeWidth={2.25} />
          </span>
          <span>Settings saved</span>
        </div>
      ) : null}
    </section>
  );
}
