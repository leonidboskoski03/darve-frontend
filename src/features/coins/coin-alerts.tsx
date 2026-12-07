import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { showToast } from '@/design-system/toast-store';
import { createCoinReadClient } from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { coinAlerts } from './model';

const POLL_MS = 60_000;
/**
 * Mounted once in the signed-in workspace. Checks the coin account every minute (and on
 * focus); when its revision moved past the last announced one, reads the newest history
 * page and shows a notification per new mission reward or support adjustment. The last
 * announced revision lives in memory only (no browser storage), so this covers what
 * happens while Darve is open.
 */
export function CoinAlerts({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const client = useMemo(() => createCoinReadClient(session), [session]);
  const seenRef = useRef<number | null>(null);
  const account = useQuery({
    queryKey: snapshot.scope.key(['coins', 'account']),
    queryFn: ({ signal }) => client.account(signal),
    retry: false,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
  });
  const revision = account.isError ? null : (account.data?.data.revision ?? null);
  useEffect(() => {
    if (revision === null) return;
    const seen = seenRef.current;
    // First read: start from now instead of announcing old history.
    if (seen === null || revision < seen) {
      seenRef.current = revision;
      return;
    }
    if (revision === seen) return;
    const controller = new AbortController();
    client
      .ledger({}, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        seenRef.current = Math.max(seenRef.current ?? 0, revision);
        for (const alert of coinAlerts(page.data.items, seen))
          showToast({ ...alert, tone: 'success', duration: 8000 });
        void snapshot.scope.queryClient.invalidateQueries({
          queryKey: snapshot.scope.key(['coins']),
        });
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [revision, client, snapshot.scope]);
  return null;
}
