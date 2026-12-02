import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createCoinReadClient, coinAmount } from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import './balance-chip.css';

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

  if (account.isPending) {
    return (
      <a className="coin-balance-chip is-loading" href="/coins" aria-label="Coins">
        <span className="coin-balance-chip__mark" aria-hidden="true" />
        <span className="coin-balance-chip__meta">
          <span className="coin-balance-chip__value">…</span>
          <span className="coin-balance-chip__hint">Coins</span>
        </span>
        <span className="coin-balance-chip__chevron" aria-hidden="true" />
      </a>
    );
  }

  if (account.isError || !account.data) {
    return (
      <a className="coin-balance-chip is-quiet" href="/coins" aria-label="Open coins">
        <span className="coin-balance-chip__mark" aria-hidden="true" />
        <span className="coin-balance-chip__meta">
          <span className="coin-balance-chip__value">—</span>
          <span className="coin-balance-chip__hint">Coins</span>
        </span>
        <span className="coin-balance-chip__chevron" aria-hidden="true" />
      </a>
    );
  }

  const balance = coinAmount(account.data.data.balance);

  return (
    <a
      className="coin-balance-chip"
      href="/coins"
      aria-label={`${balance} coins. Open coins and missions`}
      title="Open coins"
    >
      <span className="coin-balance-chip__mark" aria-hidden="true" />
      <span className="coin-balance-chip__meta">
        <span className="coin-balance-chip__value">{balance}</span>
        <span className="coin-balance-chip__hint">Coins</span>
      </span>
      <span className="coin-balance-chip__chevron" aria-hidden="true" />
    </a>
  );
}
