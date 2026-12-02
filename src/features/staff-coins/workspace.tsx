import { NavigationLink } from '@/design-system/navigation-link';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Brand } from '@/design-system/brand';
import { Button } from '@/design-system/button';
import { TextField } from '@/design-system/text-field';
import { createStaffCoinClient, type StaffCoinClient } from '@/services/staff-coins/index';
import type { StaffAccess } from '@/services/staff-access/index';
import type { CoinToolSelection } from './model';
import { Command } from './command';
import { Configuration, Account, Prices, Fees } from './views';
import './workspace.css';
function Workspace({
  client,
  selection,
  onSelect,
}: {
  client: StaffCoinClient;
  selection: CoinToolSelection;
  onSelect: (value: CoinToolSelection) => void;
}) {
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot),
    [epoch, setEpoch] = useState(0),
    [ownerDraft, setOwnerDraft] = useState({ selection: selection.owner, value: selection.owner }),
    [searchDraft, setSearchDraft] = useState(''),
    [prefix, setPrefix] = useState('');
  const search = useQuery({
    queryKey: client.scope.key(['staff-coins', 'creator-search', prefix]),
    queryFn: ({ signal }) => client.searchCreators(prefix, signal),
    enabled: selection.view === 'account' && prefix.length >= 2 && searchDraft.trim() === prefix,
    gcTime: 0,
    retry: false,
  });
  const refresh = useMemo(
    () => () => {
      void client.scope.queryClient.cancelQueries({ queryKey: client.scope.key(['staff-coins']) });
      client.scope.queryClient.removeQueries({ queryKey: client.scope.key(['staff-coins']) });
      setEpoch((value) => value + 1);
    },
    [client],
  );
  const blocked = Boolean(state.attempt);
  const owner = ownerDraft.selection === selection.owner ? ownerDraft.value : selection.owner;
  return (
    <div className="staff-coins-shell">
      <a className="skip-link" href="#staff-coins-main">
        Skip to coin tools
      </a>
      <header className="staff-coins-topbar">
        <Brand />
        <span>Owner coin tools</span>
        <nav aria-label="Staff workspace">
          <NavigationLink to="/tickets">Support desk</NavigationLink>
          <NavigationLink to="/reviews">Inspection and reviews</NavigationLink>
          <NavigationLink to="/">Staff access</NavigationLink>
          <NavigationLink to="/bots">DarveBot accounts</NavigationLink>
          <Button tone="secondary" onClick={() => void client.access.logout()}>
            Sign out
          </Button>
        </nav>
      </header>
      <main id="staff-coins-main" tabIndex={-1}>
        <header>
          <h1>Coin administration</h1>
          <p>
            Review current rewards, creator balances and template prices. Coins have no cash value.
          </p>
        </header>
        <nav className="staff-coins-actions" aria-label="Coin tools">
          {(['configuration', 'account', 'prices', 'fees'] as const).map((view) => (
            <Button
              key={view}
              tone={selection.view === view ? 'primary' : 'quiet'}
              disabled={blocked}
              onClick={() => onSelect({ ...selection, view })}
            >
              {view === 'configuration'
                ? 'Rewards and configuration'
                : view === 'account'
                  ? 'Creator account'
                  : view === 'prices'
                    ? 'Template prices'
                    : 'Creator fees'}
            </Button>
          ))}
          <Button tone="secondary" disabled={state.phase === 'sending'} onClick={refresh}>
            Refresh coin records
          </Button>
        </nav>
        <Command client={client} refresh={refresh} />
        {selection.view === 'account' ? (
          <section aria-labelledby="creator-search-heading">
            <h2 id="creator-search-heading">Find a creator</h2>
            <form
              className="staff-coins-filter"
              onSubmit={(event) => {
                event.preventDefault();
                if (searchDraft.trim() === prefix) void search.refetch();
                else setPrefix(searchDraft.trim());
              }}
            >
              <TextField
                label="Creator name or login"
                value={searchDraft}
                minLength={2}
                maxLength={100}
                onChange={(event) => setSearchDraft(event.target.value)}
                disabled={blocked}
              />
              <Button type="submit" disabled={blocked || searchDraft.trim().length < 2}>
                Search creators
              </Button>
            </form>
            {prefix && searchDraft.trim() === prefix ? (
              search.isPending || search.isFetching ? (
                <p role="status">Searching creators...</p>
              ) : search.isError ? (
                <p role="alert">Creator search is unavailable. Try again shortly.</p>
              ) : search.data.length ? (
                <ul>
                  {search.data.map((creator) => (
                    <li key={creator.id}>
                      <Button
                        tone="quiet"
                        disabled={blocked}
                        onClick={() => {
                          setOwnerDraft({ selection: creator.id, value: creator.id });
                          setPrefix('');
                          setSearchDraft('');
                          onSelect({ ...selection, owner: creator.id });
                        }}
                      >
                        {creator.displayName || 'Unnamed creator'} · {creator.id.slice(0, 8)}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No creators match that prefix.</p>
              )
            ) : null}
          </section>
        ) : null}
        {selection.view === 'account' || selection.view === 'fees' ? (
          <form
            className="staff-coins-filter"
            onSubmit={(event) => {
              event.preventDefault();
              onSelect({ ...selection, owner: owner.trim().toLowerCase() });
            }}
          >
            <TextField
              label="Creator account ID"
              required
              pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
              value={owner}
              disabled={blocked}
              onChange={(event) =>
                setOwnerDraft({ selection: selection.owner, value: event.target.value })
              }
            />
            <Button type="submit" disabled={blocked}>
              {selection.view === 'fees' ? 'Read fee agreement' : 'Read creator account'}
            </Button>
          </form>
        ) : null}
        {selection.view === 'configuration' ? (
          <Configuration
            key={'configuration:' + epoch}
            client={client}
            epoch={epoch}
            blocked={blocked}
          />
        ) : selection.view === 'account' ? (
          <Account
            key={selection.owner + ':' + epoch}
            client={client}
            owner={selection.owner}
            epoch={epoch}
            blocked={blocked}
          />
        ) : selection.view === 'fees' ? (
          <Fees
            key={'fees:' + selection.owner + ':' + epoch}
            client={client}
            owner={selection.owner}
            epoch={epoch}
            blocked={blocked}
          />
        ) : (
          <Prices
            key={selection.template + ':' + epoch}
            client={client}
            template={selection.template}
            epoch={epoch}
            blocked={blocked}
            choose={(template) => onSelect({ ...selection, template })}
          />
        )}
      </main>
    </div>
  );
}
export function StaffCoins({
  access,
  selection,
  onSelect,
}: {
  access: StaffAccess;
  selection: CoinToolSelection;
  onSelect: (value: CoinToolSelection) => void;
}) {
  const client = useMemo(() => createStaffCoinClient(access), [access]);
  return (
    <QueryClientProvider client={client.scope.queryClient}>
      <Workspace client={client} selection={selection} onSelect={onSelect} />
    </QueryClientProvider>
  );
}
