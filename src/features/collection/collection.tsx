import { useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { ContentState } from '@/design-system/content-state';
import { createCollectionClient } from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import type { CollectionLaunchConfig } from './launch-config';
import { CollectionRound } from './round';
import { useCurrentCollection } from './current-query';
import './collection.css';

export function Collection({
  session,
  snapshot,
  roundId,
  onLaunch: _onLaunch,
  onStarted,
  onFinished,
  collected,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  roundId?: string | undefined;
  /** Kept for route compatibility — setup now lives on Dashboard settings. */
  onLaunch: (config: CollectionLaunchConfig) => void;
  onStarted: (roundId: string) => void;
  onFinished: () => void;
  /** Idle / live Collection page slot — compose Collected ideas from the route. */
  collected?: ReactNode;
}) {
  void _onLaunch;
  const client = useMemo(() => createCollectionClient(session), [session]);
  const queryClient = useQueryClient();
  const [startedId, setStartedId] = useState<string | null>(null);
  const current = useCurrentCollection(client, snapshot.scope);
  const confirmed = current.isSuccess && !current.isFetching;
  const resumedId = confirmed ? current.data : null;
  const liveId = roundId ?? startedId ?? resumedId;

  const handleStarted = (id: string) => {
    queryClient.setQueryData(snapshot.scope.key(['collection-current']), id);
    onStarted(id);
  };

  const handleFinished = () => {
    setStartedId(null);
    queryClient.setQueryData(snapshot.scope.key(['collection-current']), null);
    onFinished();
    void current.refetch();
  };

  void handleStarted;

  return (
    <div className="collection-page">
      {liveId ? (
        <CollectionRound
          key={liveId}
          client={client}
          snapshot={snapshot}
          roundId={liveId}
          origin={session.origin!}
          onFinished={handleFinished}
        />
      ) : (
        <>
          {current.isPending || current.isFetching ? (
            <LoadingState label="Checking for an active collection" />
          ) : null}
          {current.isError ? (
            <ContentState
              kind="unavailable"
              title="Couldn’t check for a live collection"
              action={
                <Button
                  tone="secondary"
                  onClick={() => {
                    void current.refetch();
                  }}
                >
                  Try again
                </Button>
              }
            >
              <p>Confirm whether a collection is already running before starting another one.</p>
            </ContentState>
          ) : null}
          {current.data === null ? (
            <ContentState
              kind="empty"
              title="Setup moved to Dashboard"
              action={
                <a className="ds-control ds-control--primary" href="/dashboard">
                  Open dashboard
                </a>
              }
            >
              <p>
                Round length, stream delay, context, and platform options open from Settings on
                Start collection. Collected challenges stay on the dashboard.
              </p>
            </ContentState>
          ) : null}
          {collected}
        </>
      )}
    </div>
  );
}
