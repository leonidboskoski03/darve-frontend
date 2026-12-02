import { useContext, useEffect } from 'react';
import { AccountSettings, CreatorAccess } from '@/features/creator-access/index';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';

function Configured({ origin }: { origin: string }) {
  const { controller, snapshot } = useCreatorSession();
  const user = snapshot.user;
  if (snapshot.phase !== 'authenticated' || user?.termsStatus.status !== 'accepted')
    return (
      <CreatorAccess
        runtime={{ origin, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  return (
    <AccountSettings displayName={user.displayName} session={controller} scope={snapshot.scope} />
  );
}

export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'My account — Darve';
  }, []);
  return session?.origin ? (
    <Configured origin={session.origin} />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
