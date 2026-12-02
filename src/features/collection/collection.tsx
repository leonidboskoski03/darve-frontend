import { useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { ContentState } from '@/design-system/content-state';
import { createCollectionClient } from '@/services/collection/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import type { CollectionLaunchConfig } from './launch-config';
import { CollectionSetup } from './setup';
import { CollectionRound } from './round';
import { useCurrentCollection } from './current-query';
import './collection.css';

export function Collection({
  session,
  snapshot,
  roundId,
  onLaunch,
  onStarted,
  onFinished,
  collected,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  roundId?: string | undefined;
  onLaunch: (config: CollectionLaunchConfig) => void;
  onStarted: (roundId: string) => void;
  onFinished: () => void;
  /** Idle / live Collection page slot — compose Collected ideas from the route. */
  collected?: ReactNode;
}) {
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
            <CollectionSetup
              session={session}
              client={client}
              snapshot={snapshot}
              onLaunch={onLaunch}
              onStarted={handleStarted}
              onActiveConflict={() => {
                void current.refetch();
              }}
            />
          ) : null}
          {collected}
        </>
      )}
    </div>
  );
}
