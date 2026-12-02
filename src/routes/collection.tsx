import { useContext, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess } from '@/features/creator-access/index';
import { Collection } from '@/features/collection/index';
import { ChallengesBoard } from '@/features/reporting/index';
import { CollectedIdeas } from '@/features/suggestion-review/index';

function Configured() {
  const { controller, snapshot } = useCreatorSession();
  const { roundId } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const previewRound = search.get('round') ?? undefined;
  if (snapshot.phase !== 'authenticated' || snapshot.user?.termsStatus.status !== 'accepted')
    return (
      <CreatorAccess
        runtime={{ origin: controller.origin!, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  return (
    <Collection
      session={controller}
      snapshot={snapshot}
      roundId={roundId}
      onLaunch={(config) => {
        void navigate('/dashboard', {
          replace: true,
          state: { autoStartCollection: config },
        });
      }}
      onStarted={(startedRoundId) => {
        void navigate('/dashboard', {
          replace: true,
          state: { startedRoundId },
        });
      }}
      onFinished={() => {
        if (roundId) void navigate('/collection', { replace: true });
      }}
      collected={
        <ChallengesBoard
          session={controller}
          snapshot={snapshot}
          view="collected"
          origin="challenges"
          onView={() => undefined}
          collectedOnly
          collected={(onCount) => (
            <CollectedIdeas
              session={controller}
              snapshot={snapshot}
              {...(previewRound ? { roundId: previewRound } : {})}
              onCount={onCount}
            />
          )}
        />
      }
    />
  );
}
export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'Collection · Darve';
  }, []);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
