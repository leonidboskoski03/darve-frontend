import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Play, Settings, X } from 'lucide-react';
import { IconButton } from '@/design-system/icon-button';
import { Button } from '@/design-system/button';
import {
  createCollectionClient,
  retainNewerRound,
  type CollectionClient,
  type RoundRead,
} from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionSetup } from './setup';
import { initialStreamDefaults } from './stream-defaults';
import { StreamSettingsDialog } from './stream-settings';
import { CollectionRound } from './round';
import { useCurrentCollection } from './current-query';
import { reviewable } from './round-stage';
import './collection.css';
import './dashboard-stage.css';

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
  onState,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  roundId: string;
  origin: string | undefined;
  review: (roundId: string) => ReactNode;
  onNew: () => void;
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
  const ended = round ? round.state === 'closed' || round.state === 'failed' : query.isError;
  useEffect(() => {
    onState(picking ? 'review' : 'live');
  }, [picking, onState]);

  return (
    <section
      className={'dash-stage dash-round' + (picking ? ' is-review' : '')}
      aria-label={picking ? 'Pick a challenge' : 'Collection'}
    >
      {ended ? (
        <div className="dash-round__bar">
          <span>
            {picking ? 'Collection ended. Your viewers’ ideas are in.' : 'Round finished.'}
          </span>
          <Button tone="secondary" onClick={onNew}>
            <ArrowLeft size={15} aria-hidden="true" />
            Start a new collection
          </Button>
        </div>
      ) : null}
      {picking ? (
        review(roundId)
      ) : (
        <CollectionRound
          key={roundId}
          client={client}
          snapshot={snapshot}
          roundId={roundId}
          origin={origin}
          embedded
        />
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
  /** The idea review for a finished round, composed by the route. */
  review: (roundId: string) => ReactNode;
}) {
  const client = useMemo(() => createCollectionClient(session), [session]);
  const current = useCurrentCollection(client, snapshot.scope);
  const [setup, setSetup] = useState(false);
  const [defaults, setDefaults] = useState(initialStreamDefaults);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const checking = current.isPending || current.isFetching;
  const active = !checking && current.isSuccess ? current.data : null;

  // Pin a running round into the URL, so it stays on screen after it closes.
  useEffect(() => {
    if (!roundId && active) onRound(active, true);
  }, [roundId, active, onRound]);

  const shown = roundId ?? active;
  useEffect(() => {
    if (!shown) onState(setup ? 'setup' : 'idle');
  }, [shown, setup, onState]);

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
          onRound(null);
        }}
      />
    );

  if (setup)
    return (
      <section className="dash-stage dash-setup-stage" aria-labelledby="dash-setup-title">
        <header className="dash-stage__head dash-setup-stage__head">
          <h2 id="dash-setup-title">New collection</h2>
          <IconButton label="Cancel" onClick={() => setSetup(false)}>
            <X size={16} aria-hidden="true" />
          </IconButton>
        </header>
        <CollectionSetup
          client={client}
          snapshot={snapshot}
          embedded
          defaults={defaults}
          startAllowed={current.isSuccess && !current.isFetching && current.data === null}
          onActiveConflict={() => {
            void current.refetch();
          }}
          onStarted={(id) => {
            setSetup(false);
            onRound(id);
          }}
        />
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
      <StreamSettingsDialog
        open={settingsOpen}
        value={defaults}
        onDismiss={() => setSettingsOpen(false)}
        onSave={(next) => {
          setDefaults(next);
          setSettingsOpen(false);
        }}
      />
    </>
  );
}
