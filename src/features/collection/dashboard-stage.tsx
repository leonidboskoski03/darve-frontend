import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, Play, RotateCcw, Settings } from 'lucide-react';
import { IconButton } from '@/design-system/icon-button';
import { Button } from '@/design-system/button';
import {
  createCollectionClient,
  retainNewerRound,
  type CollectionClient,
  type RoundRead,
} from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createOverlayOwner, overlayMessage } from '@/services/overlay/index';
import { readStreamSettings, writeStreamSettings } from '@/services/stream-settings/index';
import { LaunchSequence } from './launch-sequence';
import { LiveFocus } from './live-focus';
import { useOpenRound } from './use-open-round';
import { initialStreamDefaults, parseStreamDefaults } from './stream-defaults';
import { StreamSettingsDialog } from './stream-settings';
import { useCurrentCollection } from './current-query';
import { reviewable } from './round-stage';
import './collection.css';
import './dashboard-stage.css';
import './focus.css';

/** setup = the launch sequence after Start; live = a round on screen until its ideas are ready. */
export type DashboardStageState = 'idle' | 'setup' | 'live' | 'review';

function StartCard({
  checking,
  failed,
  onStart,
  onCheck,
  onSettings,
}: {
  checking: boolean;
  failed: boolean;
  onStart: () => void;
  onCheck: () => void;
  onSettings: () => void;
}) {
  return (
    <section className="dash-stage dash-start" aria-labelledby="dash-start-title">
      <div className="dash-start__copy">
        <h2 id="dash-start-title">Your next challenge starts here</h2>
        <p>
          Chat pitches ideas with <strong>#darve</strong>, Darve ranks them, you pick one.
        </p>
      </div>
      <div className="dash-start__actions">
        <IconButton label="Stream settings" onClick={onSettings}>
          <Settings size={18} aria-hidden="true" />
        </IconButton>
        <Button className="dash-start__button" disabled={checking || failed} onClick={onStart}>
          <Play size={18} fill="currentColor" aria-hidden="true" />
          {checking ? 'Checking for an active collection…' : 'Start collection'}
        </Button>
      </div>
      {failed ? (
        <p className="dash-stage__problem dash-start__problem" role="alert">
          Active collection could not be checked.{' '}
          <button type="button" className="dash-start__retry" onClick={onCheck}>
            Check again
          </button>
        </p>
      ) : null}
    </section>
  );
}

function RoundStage({
  client,
  snapshot,
  roundId,
  origin,
  review,
  onNew,
  onClose,
  onPicked,
  onState,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  roundId: string;
  origin: string | undefined;
  review: (roundId: string, onPicked: () => void) => ReactNode;
  onNew: () => void;
  /** Leave this round for the Start card; it is no longer offered to come back to. */
  onClose: () => void;
  onPicked: () => void;
  onState: (state: DashboardStageState) => void;
}) {
  const key = snapshot.scope.key(['collection-round', roundId]);
  const cache = snapshot.scope.queryClient;
  // Shares the round page's cache entry; that page owns polling while the round is live.
  const query = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      retainNewerRound(cache.getQueryData<RoundRead>(key), await client.round(roundId, signal)),
    retry: false,
  });
  const round = query.data?.round;
  const picking = round ? reviewable(round) : false;
  // Plays the "ideas are in" reveal only when this screen watched the round close.
  const [watched, setWatched] = useState(false);
  if (round && !picking && !watched) setWatched(true);
  useEffect(() => {
    onState(picking ? 'review' : 'live');
  }, [picking, onState]);

  return (
    <section
      className={'dash-stage dash-round is-focus' + (picking ? ' is-review' : '')}
      aria-label={picking ? 'Pick a challenge' : 'Collection'}
    >
      {picking ? (
        <div
          key="pick"
          className="focus stage-scene"
          data-scene="pick"
          data-intro={watched ? '' : undefined}
        >
          <div className="focus__bar">
            <Button tone="quiet" onClick={onClose}>
              <ArrowLeft size={15} aria-hidden="true" />
              Skip this round
            </Button>
            <Button tone="secondary" onClick={onNew}>
              <RotateCcw size={15} aria-hidden="true" />
              New collection
            </Button>
          </div>
          {review(roundId, onPicked)}
          {watched ? (
            <div className="scene-curtain" aria-hidden="true">
              <span className="scene-curtain__ring" />
              <span className="scene-curtain__ring" />
              <strong>Your top ideas are in</strong>
            </div>
          ) : null}
        </div>
      ) : (
        <div key="live" className="stage-scene" data-scene="live">
          <LiveFocus
            key={roundId}
            client={client}
            snapshot={snapshot}
            roundId={roundId}
            origin={origin}
            onNew={onNew}
            onClose={onClose}
          />
        </div>
      )}
    </section>
  );
}

/**
 * The collection half of the dashboard: start, follow the live round and pick an idea, all in
 * place. The round being shown lives in the URL so a reload or a closed round keeps it.
 */
export function DashboardStage({
  session,
  snapshot,
  roundId,
  onRound,
  onState,
  review,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  roundId: string | null;
  onRound: (roundId: string | null, replace?: boolean) => void;
  onState: (state: DashboardStageState) => void;
  /** The idea review for a finished round, composed by the route; call onPicked on accept. */
  review: (roundId: string, onPicked: () => void) => ReactNode;
}) {
  const client = useMemo(() => createCollectionClient(session), [session]);
  const current = useCurrentCollection(client, snapshot.scope);
  const [setup, setSetup] = useState(false);
  // Next-collection settings survive reloads, per creator.
  const userId = snapshot.user?.id ?? null;
  const [defaults, setDefaults] = useState(() =>
    userId ? parseStreamDefaults(readStreamSettings(userId)) : initialStreamDefaults,
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Stream delay is the creator's account setting, shared with the overlay settings page.
  const overlay = useMemo(() => createOverlayOwner(session), [session]);
  const preferencesKey = snapshot.scope.key(['overlay-preferences']);
  const preferences = useQuery({
    queryKey: preferencesKey,
    queryFn: ({ signal }) => overlay.preferences(signal),
    enabled: settingsOpen,
    retry: false,
  });
  const saveDelay = useMutation({
    mutationFn: (seconds: number) => {
      const current = preferences.data!;
      return overlay.save({
        streamDelaySeconds: seconds,
        expectedVersion: current.version,
        styles: current.styles,
      });
    },
    retry: false,
    networkMode: 'always',
    onSuccess: (saved) => snapshot.scope.queryClient.setQueryData(preferencesKey, saved),
    onError: () => {
      void preferences.refetch();
    },
  });
  const checking = current.isPending || current.isFetching;
  const active = !checking && current.isSuccess ? current.data : null;
  // The round started here and not picked from yet: the dashboard returns to it.
  const [open, setOpen] = useOpenRound(userId);
  // Shown at once after Start, before the URL catches up, so nothing flashes in between.
  const [started, setStarted] = useState<string | null>(null);

  // Pin a running or unpicked round into the URL, so it stays on screen after it closes and a
  // click on Dashboard brings the streamer back to it.
  const resume = active ?? open;
  useEffect(() => {
    if (!roundId && resume) onRound(resume, true);
  }, [roundId, resume, onRound]);

  const shown = roundId ?? started ?? resume;
  const leaveRound = () => {
    setOpen(null);
    setStarted(null);
    onRound(null);
  };
  useEffect(() => {
    if (!shown) onState(setup ? 'setup' : 'idle');
  }, [shown, setup, onState]);

  const settingsDialog = (
    <StreamSettingsDialog
      open={settingsOpen}
      value={defaults}
      delay={{
        seconds: preferences.data ? (preferences.data.streamDelaySeconds ?? 0) : null,
        loading: preferences.isPending && preferences.fetchStatus !== 'idle',
      }}
      saving={saveDelay.isPending}
      error={saveDelay.error ? overlayMessage(saveDelay.error) : null}
      onDismiss={() => {
        saveDelay.reset();
        setSettingsOpen(false);
      }}
      onSave={(next, delaySeconds) => {
        const close = () => {
          setDefaults(next);
          if (userId) writeStreamSettings(userId, next);
          saveDelay.reset();
          setSettingsOpen(false);
        };
        if (delaySeconds === null || delaySeconds === (preferences.data?.streamDelaySeconds ?? 0))
          return close();
        saveDelay.mutate(delaySeconds, { onSuccess: close });
      }}
    />
  );

  if (shown)
    return (
      <RoundStage
        key={shown}
        client={client}
        snapshot={snapshot}
        roundId={shown}
        origin={session.origin}
        review={review}
        onState={onState}
        onNew={() => {
          void current.refetch();
          setSetup(true);
          leaveRound();
        }}
        onClose={leaveRound}
        onPicked={() => setOpen(null)}
      />
    );

  if (setup)
    return (
      <section className="dash-stage dash-round is-focus" aria-label="Starting collection">
        <div className="focus stage-scene" data-scene="setup">
          <LaunchSequence
            client={client}
            snapshot={snapshot}
            defaults={defaults}
            startAllowed={current.isSuccess && !current.isFetching && current.data === null}
            onCancel={() => setSetup(false)}
            onEditSettings={() => setSettingsOpen(true)}
            onActiveConflict={() => {
              void current.refetch();
            }}
            onStarted={(id) => {
              setOpen(id);
              setStarted(id);
              setSetup(false);
              onRound(id);
            }}
          />
        </div>
        {settingsDialog}
      </section>
    );

  return (
    <>
      <StartCard
        checking={checking}
        failed={current.isError}
        onStart={() => setSetup(true)}
        onCheck={() => {
          void current.refetch();
        }}
        onSettings={() => setSettingsOpen(true)}
      />
      {settingsDialog}
    </>
  );
}
