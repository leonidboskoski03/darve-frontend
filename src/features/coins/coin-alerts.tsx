import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { showToast } from '@/design-system/toast-store';
import { createCoinReadClient } from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { coinAlerts } from './model';

const POLL_MS = 60_000;
/**
 * Mounted once in the signed-in workspace. Checks the coin account every minute (and on
 * focus). The backend remembers the last ledger revision this creator was notified about
 * (seenRevision), so coins that arrived while signed out are announced after the next
 * sign-in: newer history rows become notifications, then the mark moves forward.
 */
export function CoinAlerts({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const client = useMemo(() => createCoinReadClient(session), [session]);
  // What this tab already announced, so a slow mark never repeats a notification.
  const announced = useRef(0);
  const account = useQuery({
    queryKey: snapshot.scope.key(['coins', 'account']),
    queryFn: ({ signal }) => client.account(signal),
    retry: false,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
  });
  const data = account.isError ? null : (account.data?.data ?? null);
  const revision = data?.revision ?? null;
  // undefined: not known (no data yet, or a backend without the field): stay quiet.
  const stored = data?.seenRevision;
  useEffect(() => {
    if (revision === null || stored === undefined || revision === 0) return;
    const mark = () => void client.markSeen(revision).catch(() => undefined);
    // Never marked before (first sign-in with this feature): start from now, no old news.
    if (stored === null) {
      announced.current = revision;
      return mark();
    }
    const seen = Math.max(stored, announced.current);
    if (revision <= seen) return;
    const controller = new AbortController();
    client
      .ledger({}, controller.signal)
      .then((page) => {
        if (controller.signal.aborted || announced.current >= revision) return;
        announced.current = revision;
        for (const alert of coinAlerts(page.data.items, seen))
          showToast({ ...alert, tone: 'success', duration: 8000 });
        mark();
        void snapshot.scope.queryClient.invalidateQueries({
          queryKey: snapshot.scope.key(['coins']),
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [revision, stored, client, snapshot.scope]);
  return null;
}
