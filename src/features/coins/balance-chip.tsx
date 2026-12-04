import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import { createCoinReadClient, coinAmount } from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { readCoinBalance, subscribeCoinBalance, writeCoinBalance } from './balance-store';
import './balance-chip.css';

export function CoinBalanceChip({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const client = useMemo(() => createCoinReadClient(session), [session]);
  const shared = useSyncExternalStore(subscribeCoinBalance, readCoinBalance, readCoinBalance);
  const account = useQuery({
    queryKey: snapshot.scope.key(['coins', 'account']),
    queryFn: ({ signal }) => client.account(signal),
    retry: false,
  });
  const remote = account.data?.data.spendableBalance;

  useEffect(() => {
    if (remote && readCoinBalance() === null) writeCoinBalance(remote);
  }, [remote]);

  if (account.isPending && !shared) {
    return (
      <a className="coin-balance-chip is-loading" href="/coins" aria-label="Coins">
        <span className="coin-balance-chip__mark" aria-hidden="true">
          <Coins size={15} strokeWidth={2.25} />
        </span>
        <span className="coin-balance-chip__meta">
          <span className="coin-balance-chip__value">…</span>
          <span className="coin-balance-chip__hint">coins</span>
        </span>
      </a>
    );
  }

  if ((account.isError || !account.data) && !shared) {
    return (
      <a className="coin-balance-chip is-quiet" href="/coins" aria-label="Open coins">
        <span className="coin-balance-chip__mark" aria-hidden="true">
          <Coins size={15} strokeWidth={2.25} />
        </span>
        <span className="coin-balance-chip__meta">
          <span className="coin-balance-chip__value">—</span>
          <span className="coin-balance-chip__hint">coins</span>
        </span>
      </a>
    );
  }

  const raw = shared ?? account.data!.data.spendableBalance;
  const balance = coinAmount(raw);

  return (
    <a
      className="coin-balance-chip"
      href="/coins"
      aria-label={`${balance} coins. Open coins and missions`}
      title="Open coins"
    >
      <span className="coin-balance-chip__mark" aria-hidden="true">
        <Coins size={15} strokeWidth={2.25} />
      </span>
      <span className="coin-balance-chip__meta">
        <span className="coin-balance-chip__value">{balance}</span>
        <span className="coin-balance-chip__hint">coins</span>
      </span>
    </a>
  );
}
