import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ProviderMark } from '@/design-system/provider-mark';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import type { CollectionClient } from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import { StartSettings } from './start-settings';

const providers = [
  { id: 'twitch', name: 'Twitch' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'kick', name: 'Kick' },
] as const;

function HowItWorks() {
  return (
    <aside className="collection-help" aria-labelledby="collection-help-title">
      <p className="collection-eyebrow" id="collection-help-title">
        How it works
      </p>
      <ol className="collection-help__steps">
        <li>
          <strong>Pick your live stream</strong>
          <span>One platform per collection, with its own permissions.</span>
        </li>
        <li>
          <strong>Start a collection</strong>
          <span>Viewers send #darve followed by their challenge.</span>
        </li>
        <li>
          <strong>Review after collection</strong>
          <span>The round stays on the server if you disconnect.</span>
        </li>
      </ol>
    </aside>
  );
}

export function CollectionSetup({
  session,
  client,
  snapshot,
  onStarted,
  onActiveConflict,
}: {
  session: CreatorSession;
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  onStarted: (roundId: string) => void;
  onActiveConflict: () => void;
}) {
  const [provider, setProvider] = useState<Connection['provider']>('twitch');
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
      <div className="collection-page-heading">
        <span className="collection-eyebrow">Your stream</span>
        <h1>Collection setup</h1>
        <p>
          Pick your live stream and timer here. Start collecting from the Dashboard. Viewers send
          ideas with <strong>#darve</strong>.
        </p>
      </div>

      <div className="collection-setup-grid">
        <section className="collection-panel collection-setup" aria-labelledby="setup-title">
          <h2 id="setup-title" className="sr-only">
            Collection setup
          </h2>

          <div className="collection-setup__block">
            <p className="collection-setup__label">Platform</p>
            <fieldset className="collection-fieldset" disabled={locked}>
              <legend className="sr-only">Streaming platform</legend>
              <div className="collection-platforms">
                {providers.map((item) => (
                  <label key={item.id} className="collection-platform">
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
              </div>
            </fieldset>

            {query.isPending ? (
              <LoadingState label="Loading connected accounts" />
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
              <p className="collection-muted">
                {query.hasNextPage
                  ? 'Load the remaining accounts before choosing a source.'
                  : 'No account connected on this platform.'}{' '}
                <a href="/integrations">Manage connections</a>
              </p>
            ) : accounts.length > 1 ? (
              <label className="ds-field">
                <span className="ds-field__label">Account</span>
                <select
                  className="ds-input"
                  value={selected?.id ?? ''}
                  disabled={locked}
                  onChange={(event) => setConnectionId(event.target.value)}
                >
                  <option value="" disabled>
                    Choose an account
                  </option>
                  {accounts.map((row) => (
                    <option value={row.id} key={row.id}>
                      {row.channels
                        .map((channel) => channel.displayName ?? 'Connected channel')
                        .join(', ') || 'Connected account'}
                    </option>
                  ))}
                </select>
              </label>
            ) : selected ? (
              <p className="collection-muted">
                Connected as <strong>{selected.channels[0]?.displayName ?? 'your account'}</strong>
              </p>
            ) : null}

            {query.hasNextPage ? (
              <Button
                tone="secondary"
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

          {selected && (locked || (!query.hasNextPage && !query.isError)) ? (
            <StartSettings
              key={`${selected.id}:${selected.version}`}
              session={session}
              client={client}
              snapshot={snapshot}
              connection={selected}
              onStarted={onStarted}
              onLocked={(value) => setHeldConnection(value ? selected : null)}
              onActiveConflict={onActiveConflict}
            />
          ) : null}
        </section>

        <div className="collection-setup-rail">
          <HowItWorks />
        </div>
      </div>
    </>
  );
}
