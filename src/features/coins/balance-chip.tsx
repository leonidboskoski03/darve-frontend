import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavigationLink } from '@/design-system/navigation-link';
import { createCoinReadClient, coinAmount } from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import './balance-chip.css';

/** Available coins as a link to the Coins page; shares the Coins page account query. */
export function CoinBalanceChip({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const client = useMemo(() => createCoinReadClient(session), [session]);
  const account = useQuery({
    queryKey: snapshot.scope.key(['coins', 'account']),
    queryFn: ({ signal }) => client.account(signal),
    retry: false,
  });
  const raw = account.data?.data.spendableBalance ?? null;
  const known = raw !== null && !account.isError;
  return (
    <NavigationLink
      className={
        'coin-balance-chip' + (account.isPending ? ' is-loading' : known ? '' : ' is-quiet')
      }
      to="/coins"
    >
      <span className="coin-balance-chip__mark" aria-hidden="true" />
      <span className="coin-balance-chip__meta">
        {known ? (
          <span className="coin-balance-chip__value">{coinAmount(raw)}</span>
        ) : (
          <span className="coin-balance-chip__value" aria-hidden="true">
            {account.isPending ? '…' : '—'}
          </span>
        )}{' '}
        <span className="coin-balance-chip__hint">Coins</span>
      </span>
      <span className="coin-balance-chip__chevron" aria-hidden="true" />
    </NavigationLink>
  );
}
