import { ContentState } from '@/design-system/content-state';
import { SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { TextField } from '@/design-system/text-field';
import { coinAmount, coinTime } from '@/services/coins/index';
import type { StaffCoinClient } from '@/services/staff-coins/index';

const stateLabels = {
  unconfigured: 'Unconfigured',
  synchronization_pending: 'Synchronization pending',
  synchronized: 'Synchronized',
};

export function CreatorTable({
  client,
  epoch,
  selected,
  disabled,
  onSelect,
}: {
  client: Pick<StaffCoinClient, 'scope' | 'creators'>;
  epoch: number;
  selected: string;
  disabled: boolean;
  onSelect: (id: string) => void;
}) {
  const [draft, setDraft] = useState('');
  const [prefix, setPrefix] = useState('');
  const filter = draft.trim();
  useEffect(() => {
    if (filter === prefix) return;
    const timer = window.setTimeout(() => setPrefix(filter), 300);
    return () => window.clearTimeout(timer);
  }, [filter, prefix]);
  const settled = filter === prefix;
  const query = useInfiniteQuery({
    queryKey: client.scope.key(['staff-coins', 'creators', epoch, prefix]),
    queryFn: ({ pageParam, signal }) => client.creators(prefix, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last, _pages, _param, params) =>
      params.includes(last.nextCursor) ? null : last.nextCursor,
    enabled: settled,
    gcTime: 0,
    retry: false,
  });
  const items = new Map(
    (settled ? query.data?.pages : undefined)?.flatMap((page) =>
      page.items.map((item) => [item.id, item] as const),
    ),
  );
  return (
    <section aria-labelledby="creator-list-heading">
      <h2 id="creator-list-heading">Creators</h2>
      <TextField
        type="search"
        label="Creator name or login"
        value={draft}
        maxLength={100}
        onChange={(event) => setDraft(event.target.value)}
        disabled={disabled}
      />
      {!settled || query.isPending ? <p role="status">Loading creators…</p> : null}
      {settled && query.isError ? (
        <div>
          <p role="alert">Creators could not be loaded.</p>
          <Button
            tone="quiet"
            disabled={disabled || query.isFetching}
            onClick={() =>
              void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
            }
          >
            Try again
          </Button>
        </div>
      ) : null}
      {items.size ? (
        <table className="staff-coins-creators" aria-label="Creator accounts">
          <thead>
            <tr>
              <th scope="col">Creator name</th>
              <th scope="col">Last activity</th>
              <th scope="col">Balance</th>
              <th scope="col">State</th>
            </tr>
          </thead>
          <tbody>
            {[...items.values()].map((item) => (
              <tr key={item.id}>
                <th scope="row">
                  <Button
                    tone="quiet"
                    disabled={disabled}
                    aria-current={item.id === selected ? 'true' : undefined}
                    onClick={() => onSelect(item.id)}
                  >
                    {item.displayName || 'Unnamed creator'}
                  </Button>
                </th>
                <td>
                  <time dateTime={item.lastActivityAt}>{coinTime(item.lastActivityAt)}</time>
                </td>
                <td>{coinAmount(item.balance)}</td>
                <td>{stateLabels[item.state]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : settled && query.isSuccess ? (
        <ContentState kind="empty" title="No creators found" icon={SearchX} compact>
          Try a different name or id.
        </ContentState>
      ) : null}
      {settled && query.hasNextPage && !query.isFetchNextPageError ? (
        <Button
          tone="secondary"
          disabled={disabled || query.isFetching}
          onClick={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? 'Loading more…' : 'Load more'}
        </Button>
      ) : null}
    </section>
  );
}
