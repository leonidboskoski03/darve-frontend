import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ProviderMark } from '@/design-system/provider-mark';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { MenuSelect } from '@/design-system/menu-select';
import { PageIntro } from '@/design-system/page-intro';
import type { CollectionClient } from '@/services/collection/index';
import type { Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { CollectionProblem } from './error';
import type { CollectionLaunchConfig } from './launch-config';
import { StartSettings } from './start-settings';

const providers = [
  { id: 'twitch', name: 'Twitch' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'kick', name: 'Kick' },
] as const;

export function CollectionSetup({
  session,
  client,
  snapshot,
  onLaunch,
  onStarted,
  onActiveConflict,
}: {
  session: CreatorSession;
  client: CollectionClient;
  snapshot: CreatorSnapshot;
  onLaunch: (config: CollectionLaunchConfig) => void;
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
  const accountName = selected?.channels[0]?.displayName ?? null;

  return (
    <section className="collection-setup" aria-labelledby="setup-title">
      <PageIntro
        titleId="setup-title"
        title="Setup"
        lede={
          <>
            Pick a platform, set the timer, then start. Chat sends ideas with{' '}
            <strong>#darve</strong>.
          </>
        }
      />

      <div className="collection-deck">
        <aside className="collection-deck__platforms">
          <p className="collection-setup__label" id="collection-platform-label">
            Platform
          </p>
          <div
            className="collection-platforms"
            role="radiogroup"
            aria-labelledby="collection-platform-label"
          >
            {providers.map((item) => {
              const selectedPlatform = provider === item.id;
              const connected = accounts.length > 0 && selectedPlatform && Boolean(selected);
              return (
                <label
                  key={item.id}
                  className={
                    'collection-platform' +
                    (selectedPlatform ? ' is-selected' : '') +
                    (selectedPlatform && connected ? ' is-ready' : '')
                  }
                >
                  <input
                    type="radio"
                    name="provider"
                    value={item.id}
                    checked={selectedPlatform}
                    disabled={locked}
                    onChange={() => {
                      setProvider(item.id);
                      setConnectionId('');
                    }}
                  />
                  <span className="collection-platform__icon" aria-hidden="true">
                    <ProviderMark provider={item.id} size={22} />
                  </span>
                  <span className="collection-platform__copy">
                    <span className="collection-platform__name">{item.name}</span>
                    <span className="collection-platform__hint">
                      {selectedPlatform
                        ? connected
                          ? 'Selected'
                          : query.isPending
                            ? 'Checking…'
                            : 'Not connected'
                        : 'Tap to select'}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </aside>

        <div className="collection-deck__main">
          <header className="collection-deck__head">
            <div className="collection-deck__head-copy">
              <p className="collection-setup__label">Account</p>
              {query.isPending ? (
                <LoadingState label="Loading connected accounts" />
              ) : query.isError ? (
                <div className="collection-setup__account-actions">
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
                </div>
              ) : accounts.length === 0 ? (
                <p className="collection-deck__head-status is-warn">
                  No account on this platform. <a href="/integrations">Connect one</a>
                </p>
              ) : accounts.length > 1 ? (
                <label className="ds-field collection-setup__account">
                  <span className="ds-field__label" id="collection-account-label">
                    Choose account
                  </span>
                  <MenuSelect
                    wide
                    value={selected?.id ?? ''}
                    disabled={locked}
                    aria-labelledby="collection-account-label"
                    placeholder="Choose an account"
                    options={[
                      { value: '', label: 'Choose an account', disabled: true },
                      ...accounts.map((row) => ({
                        value: row.id,
                        label:
                          row.channels
                            .map((channel) => channel.displayName ?? 'Connected channel')
                            .join(', ') || 'Connected account',
                      })),
                    ]}
                    onChange={setConnectionId}
                  />
                </label>
              ) : accountName ? (
                <p className="collection-deck__head-status is-ready">
                  <span className="collection-deck__dot" aria-hidden="true" />
                  Connected as <strong>{accountName}</strong>
                </p>
              ) : null}
            </div>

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
          </header>

          {selected && (locked || (!query.hasNextPage && !query.isError)) ? (
            <StartSettings
              key={`${selected.id}:${selected.version}`}
              session={session}
              client={client}
              snapshot={snapshot}
              connection={selected}
              onLaunch={onLaunch}
              onStarted={onStarted}
              onLocked={(value) => setHeldConnection(value ? selected : null)}
              onActiveConflict={onActiveConflict}
            />
          ) : (
            <p className="collection-deck__empty">
              Connect this platform to set the timer and start collecting.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
