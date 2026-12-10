import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageSquareText, Play, RefreshCw, Sparkles, X } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Tooltip } from '@/design-system/tooltip';
import {
  createCollectionClient,
  retainNewerRound,
  type CollectionClient,
  type RoundRead,
} from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionSetup } from './setup';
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
}: {
  checking: boolean;
  failed: boolean;
  onStart: () => void;
  onCheck: () => void;
}) {
  return (
    <section className="dash-stage dash-start" aria-labelledby="dash-start-title">
      <header className="dash-stage__head">
        <div>
          <h2 id="dash-start-title">Start collection</h2>
          <p>Open chat for ideas. Viewers type #darve followed by what you should do next.</p>
        </div>
        <Tooltip label="Ask the server whether a collection is already running">
          <Button tone="quiet" busy={checking} onClick={onCheck} className="dash-stage__check">
            <RefreshCw size={15} aria-hidden="true" />
            Check collection status
          </Button>
        </Tooltip>
      </header>
      {failed ? (
        <p className="dash-stage__problem" role="alert">
          Active collection could not be checked. Check again before starting another round.
        </p>
      ) : null}
      <button
        type="button"
        className="dash-start__button"
        disabled={checking || failed}
        onClick={onStart}
      >
        <span className="dash-start__icon" aria-hidden="true">
          <Play size={26} fill="currentColor" />
        </span>
        <span className="dash-start__label">
          {checking ? 'Checking for an active collection…' : 'Start collection'}
        </span>
        <span className="dash-start__sub">Pick your stream, set a timer and go</span>
      </button>
      <ul className="dash-start__tips">
        <li>
          <MessageSquareText size={16} aria-hidden="true" />
          Chat example: <code>#darve draw a cat as a knight</code>
        </li>
        <li>
          <Sparkles size={16} aria-hidden="true" />
          Darve ranks the ideas when collection ends, so you can pick fast.
        </li>
      </ul>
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
        <header className="dash-stage__head">
          <div>
            <span className="dash-stage__eyebrow">New collection</span>
            <h2 id="dash-setup-title">Start collection</h2>
            <p>Choose where you are live and how long chat can send ideas.</p>
          </div>
          <Button tone="quiet" onClick={() => setSetup(false)}>
            <X size={16} aria-hidden="true" />
            Cancel
          </Button>
        </header>
        <CollectionSetup
          client={client}
          snapshot={snapshot}
          embedded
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
    <StartCard
      checking={checking}
      failed={current.isError}
      onStart={() => setSetup(true)}
      onCheck={() => {
        void current.refetch();
      }}
    />
  );
}
