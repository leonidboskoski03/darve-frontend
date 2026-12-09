import { useContext, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess } from '@/features/creator-access/index';
import { PayoutSettings } from '@/features/payout-settings/index';
import { PayoutEarnings } from '@/features/reporting/index';
import { hasSetupPayoutReturn, setupPayoutPath } from '@/services/identity-navigation/index';

function Configured() {
  const { controller, snapshot } = useCreatorSession();
  if (snapshot.phase !== 'authenticated' || snapshot.user?.termsStatus.status !== 'accepted')
    return (
      <CreatorAccess
        runtime={{ origin: controller.origin!, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  // A provider link started in the setup wizard returns to the wizard, keeping the
  // reason a link came back unfinished.
  if (hasSetupPayoutReturn())
    return <Navigate to={setupPayoutPath + window.location.hash} replace />;
  return (
    <PayoutSettings
      key={snapshot.scope.id}
      session={controller}
      earnings={<PayoutEarnings session={controller} scope={snapshot.scope} />}
    />
  );
}

export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'Payout settings — Darve';
  }, []);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
