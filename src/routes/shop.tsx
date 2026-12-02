import { useContext, useEffect } from 'react';
import { CreatorAccess } from '@/features/creator-access/index';
import { CoinBalanceChip } from '@/features/coins/index';
import { Shop } from '@/features/shop/index';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';

function Configured() {
  const { controller, snapshot } = useCreatorSession();
  if (snapshot.phase !== 'authenticated')
    return (
      <CreatorAccess
        runtime={{ origin: controller.origin!, session: controller, snapshot }}
        notice={null}
        mode="connect"
      />
    );
  return (
    <Shop
      key={snapshot.scope.id}
      balance={<CoinBalanceChip session={controller} snapshot={snapshot} />}
    />
  );
}

export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'Shop · Darve';
  }, []);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
