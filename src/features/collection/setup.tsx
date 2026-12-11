import { TitleRow } from '@/design-system/info-tip';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ProviderMark } from '@/design-system/provider-mark';
import { Button } from '@/design-system/button';
import type { CollectionClient } from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import { StartSettings } from './start-settings';
import type { StreamDefaults } from './stream-defaults';

const accountName = (row: Connection) =>
  row.channels.map((channel) => channel.displayName ?? 'Connected channel').join(', ') ||
  'Connected account';

const providers = [
  { id: 'twitch', name: 'Twitch' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'kick', name: 'Kick' },
] as const;
export function CollectionSetup({
  client,
  snapshot,
  onStarted,
  startAllowed,
  onActiveConflict,
  embedded = false,
  defaults,
}: {
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  onStarted: (roundId: string) => void;
  startAllowed: boolean;
  onActiveConflict: () => void;
  /** Rendered inside the dashboard stage, which owns the heading and help. */
  embedded?: boolean;
  /** Saved stream settings from the dashboard; the creator can still change them here. */
  defaults?: StreamDefaults;
}) {
  const [provider, setProvider] = useState<Connection['provider']>(defaults?.provider ?? 'twitch');
  const [connectionId, setConnectionId] = useState('');
  const [heldConnection, setHeldConnection] = useState<Connection | null>(null);
  const locked = heldConnection !== null;
  const query = useInfiniteQuery({
    queryKey: snapshot.scope.key(['creator-connections']),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => client.connections(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor,
    retry: false,
  });
  const rows = new Map<string, Connection>();
  for (const page of query.data?.pages ?? [])
    for (const row of page.items)
      if ((rows.get(row.id)?.version ?? 0) <= row.version) rows.set(row.id, row);
  const accounts = [...rows.values()].filter((row) => row.provider === provider);
  const selected =
    heldConnection ??
    accounts.find((row) => row.id === connectionId) ??
    (accounts.length === 1 ? accounts[0] : undefined);
  return (
    <>
      {embedded ? null : (
        <div className="collection-page-heading">
          <TitleRow
            topic="collections"
            info="Give viewers a moment to share their next challenge. They post ideas in chat with #darve, then you review them and pick one."
          >
            <h1>Start collection</h1>
          </TitleRow>
        </div>
      )}
      <div className={embedded ? 'collection-setup-grid is-embedded' : 'collection-setup-grid'}>
        <div className="cs">
          <div className="cs-row">
            <span className="cs-label" id="platform-title">
              Platform
            </span>
            <fieldset className="cs-chips" disabled={locked} aria-labelledby="platform-title">
              {providers.map((item) => (
                <label key={item.id} className="cs-chip">
                  <input
                    type="radio"
                    name="provider"
                    value={item.id}
                    checked={provider === item.id}
                    onChange={() => {
                      setProvider(item.id);
                      setConnectionId('');
                    }}
                  />
                  <ProviderMark provider={item.id} />
                  <span>{item.name}</span>
                </label>
              ))}
            </fieldset>
          </div>
          <div className="cs-row">
            <span className="cs-label" id="account-title">
              Account
            </span>
            <div className="cs-value">
              {query.isPending ? (
                <span className="cs-muted">Loading accounts…</span>
              ) : query.isError ? (
                <>
                  <CollectionProblem error={query.error} />
                  <Button
                    tone="secondary"
                    disabled={locked}
                    onClick={() => {
                      void query.refetch();
                    }}
                  >
                    Refresh accounts
                  </Button>
                </>
              ) : accounts.length === 0 ? (
                <span className="cs-muted">
                  {query.hasNextPage
                    ? 'Load the remaining accounts first.'
                    : 'No account connected on this platform.'}{' '}
                  <a href="/integrations">Connect one</a>
                </span>
              ) : accounts.length === 1 && !query.hasNextPage ? (
                <strong className="cs-account">{accountName(accounts[0]!)}</strong>
              ) : (
                <select
                  className="ds-input cs-select"
                  aria-label="Connected account"
                  value={selected?.id ?? ''}
                  disabled={locked}
                  onChange={(event) => setConnectionId(event.target.value)}
                >
                  <option value="" disabled>
                    Choose an account
                  </option>
                  {accounts.map((row) => (
                    <option value={row.id} key={row.id}>
                      {accountName(row)}
                    </option>
                  ))}
                </select>
              )}
              {query.hasNextPage ? (
                <Button
                  tone="quiet"
                  busy={query.isFetchingNextPage}
                  disabled={locked}
                  onClick={() => {
                    void query.fetchNextPage();
                  }}
                >
                  Load more accounts
                </Button>
              ) : null}
            </div>
          </div>
          {selected && (locked || (!query.hasNextPage && !query.isError)) ? (
            <StartSettings
              key={`${selected.id}:${selected.version}`}
              client={client}
              snapshot={snapshot}
              connection={selected}
              onStarted={onStarted}
              onLocked={(value) => setHeldConnection(value ? selected : null)}
              startAllowed={startAllowed}
              onActiveConflict={onActiveConflict}
              {...(defaults ? { defaults } : {})}
            />
          ) : null}
        </div>
        {embedded ? null : (
          <aside className="collection-help">
            <p className="collection-eyebrow">How it works</p>
            <ol>
              <li>
                <strong>Pick your live stream</strong>
                <span>One platform per collection, with its own permissions.</span>
              </li>
              <li>
                <strong>Invite viewer ideas</strong>
                <span>Viewers send #darve followed by their challenge.</span>
              </li>
              <li>
                <strong>Review after collection</strong>
                <span>The server keeps the round and its deadline if you disconnect.</span>
              </li>
            </ol>
            <p>
              Return here to resume an active collection. Previous rounds and accepted challenges
              are available from <a href="/challenges">Challenge history</a> when a challenge was
              accepted.
            </p>
            <a href="/terms">Review account terms</a>
          </aside>
        )}
      </div>
    </>
  );
}
