import { useContext, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { CreatorAccess } from '@/features/creator-access/index';
import { CoinBalanceChip } from '@/features/coins/index';
import { Shop } from '@/features/templates/index';

/** Stripe sends the creator back with ?purchase=<id>&checkout=success|cancel. */
function purchaseReturn(query: URLSearchParams) {
  const id = query.get('purchase');
  const outcome = query.get('checkout');
  if (!id || !/^[0-9a-f-]{36}$/.test(id)) return null;
  return { id, outcome: outcome === 'cancel' ? ('cancel' as const) : ('success' as const) };
}

function Configured() {
  const { controller, snapshot } = useCreatorSession();
  const [query, setQuery] = useSearchParams();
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
      session={controller}
      balance={<CoinBalanceChip session={controller} snapshot={snapshot} />}
      selected={query.get('look')}
      onSelect={(look) => setQuery(look ? { look } : {})}
      purchase={purchaseReturn(query)}
      onPurchaseSeen={() => {
        const look = query.get('look');
        setQuery(look ? { look } : {}, { replace: true });
      }}
    />
  );
}

export function Component() {
  const session = useContext(CreatorSessionContext);
  useEffect(() => {
    document.title = 'Shop — Darve';
  }, []);
  return session?.origin ? (
    <Configured />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode="connect" />
  );
}
