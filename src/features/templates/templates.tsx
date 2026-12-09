import { TitleRow } from '@/design-system/info-tip';
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { Panel } from '@/design-system/panel';
import { StatusBadge } from '@/design-system/status-badge';
import { LoadingState } from '@/design-system/loading-state';
import { coinAmount, coinTime } from '@/services/coins/index';
import {
  createTemplateClient,
  createTemplateSelectionClient,
  redemptionBlock,
} from '@/services/templates/index';
import type { CreatorSession } from '@/services/creator-session/index';
import { supportedTemplate } from '@/entities/overlay-template/index';
import { TemplateSelection } from './selection';
import { Outcome, Review, displayNotice } from './redemption';
import './templates.css';

export function Templates({
  session,
  ownedOnly,
  navigation,
  coinHistory,
}: {
  session: CreatorSession;
  ownedOnly: boolean;
  navigation: ReactNode;
  coinHistory: ReactNode;
}) {
  const client = useMemo(() => createTemplateClient(session), [session]);
  const selector = useMemo(
    () =>
      createTemplateSelectionClient(session, (id, version, palette) =>
        Boolean(supportedTemplate(id, version, palette)),
      ),
    [session],
  );
  const selectionState = useSyncExternalStore(selector.subscribe, selector.getSnapshot);
  const selection = useQuery({
    queryKey: client.scope.key(['templates', 'selection']),
    queryFn: ({ signal }) => selector.read(signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const refreshSelection = selection.refetch;
  useEffect(() => {
    if (selectionState.phase === 'unconfirmed') void refreshSelection();
  }, [selectionState.phase, refreshSelection]);
  const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [reviewError, setReviewError] = useState(false);
  const query = useQuery({
    queryKey: client.scope.key(['templates', 'resources']),
    queryFn: ({ signal }) => client.resources(signal),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const refetch = query.refetch;
  useEffect(() => {
    if (['pending', 'uncertain', 'rejected'].includes(state.phase)) void refetch();
  }, [state.phase, refetch]);
  useEffect(() => {
    if (query.data && !query.isError && !client.scope.signal.aborted) client.reconcile(query.data);
  }, [query.data, query.isError, client, state.phase]);
  const data = !query.isError ? query.data : undefined;
  const templates = data?.catalogue.data.templates.filter((item) => !ownedOnly || item.owned);
  return (
    <div className="templates-page">
      <header className="templates-heading">
        <div>
          <TitleRow
            topic="templates"
            info="Overlay templates, which ones you own and what each costs in coins."
          >
            <h1>Templates</h1>
          </TitleRow>
          <p>Review ownership, availability and the current coin cost.</p>
        </div>
        <Button
          tone="secondary"
          disabled={query.isFetching || state.phase === 'sending'}
          onClick={() => {
            void refetch();
          }}
        >
          {query.isFetching ? 'Checking ownership…' : 'Refresh ownership'}
        </Button>
      </header>
      <Panel title="Your coins" description="Only verified available coins can be redeemed.">
        {data ? (
          <>
            <dl className="templates-balance">
              <dt>Available coins</dt>
              <dd>{coinAmount(data.account.data.spendableBalance)}</dd>
            </dl>
            {!data.account.data.redemptionAllowed && (
              <p className="templates-warning">
                New redemptions are currently unavailable for this account. Recorded ownership
                remains visible.
              </p>
            )}
            {coinHistory}
          </>
        ) : query.isPending ? (
          <LoadingState label="Checking coins and ownership…" />
        ) : (
          <p role="alert">
            Current coins and ownership could not be verified. Refresh ownership before relying on
            these values.
          </p>
        )}
      </Panel>
      <TemplateSelection
        client={selector}
        state={selectionState}
        value={selection.data}
        resources={data}
        fetching={selection.isFetching || query.isFetching}
        error={selection.isError}
        refresh={() => {
          void refreshSelection();
          void refetch();
        }}
        redemptionHeld={Boolean(state.attempt)}
      />
      {state.attempt && (
        <Review key={state.attempt.key + state.phase} client={client} state={state} />
      )}
      <Outcome state={state} />
      {reviewError && (
        <p role="alert">A current review could not be prepared. Refresh ownership and try again.</p>
      )}
      <Panel
        title="Template catalogue"
        description="Owning a template does not guarantee that it is currently available for your OBS display."
      >
        {navigation}
        {templates && (
          <ul className="templates-list">
            {templates.map((item) => {
              const owned = data?.entitlements.data.templates.find((row) => row.id === item.id);
              const ownership = owned?.ownershipState ?? item.ownershipState;
              const block = data
                ? redemptionBlock(data, item)
                : 'Current ownership is unconfirmed.';
              return (
                <li key={item.id} className="template-row">
                  <div>
                    <h3>{item.displayName}</h3>
                    <div className="templates-actions">
                      <StatusBadge
                        tone={
                          ownership === 'owned'
                            ? 'success'
                            : ownership === 'synchronization_pending'
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {ownership === 'owned'
                          ? 'Owned'
                          : ownership === 'synchronization_pending'
                            ? 'Ownership pending'
                            : 'Not owned'}
                      </StatusBadge>
                      {!item.available && <StatusBadge tone="warning">Unavailable</StatusBadge>}
                    </div>
                    <p className="templates-muted">
                      Version {item.assetVersion} ·{' '}
                      {item.amount === null
                        ? 'Price not configured'
                        : coinAmount(item.amount) + ' coins'}
                    </p>
                    {item.id !== 'standalone' ? (
                      <p className="templates-warning">
                        {supportedTemplate(item.id, item.assetVersion, item.palette)
                          ? 'This build includes the card design. Availability and its verified descriptor are rechecked when selected.'
                          : displayNotice}
                      </p>
                    ) : (
                      <p className="templates-muted">
                        Included with Darve. Available in the current OBS display.
                      </p>
                    )}
                  </div>
                  <div className="template-row-action">
                    {ownership === 'not_owned' && (
                      <>
                        <Button
                          id={'template-' + item.id}
                          tone="secondary"
                          disabled={Boolean(block) || query.isFetching || Boolean(state.attempt)}
                          onClick={() => {
                            try {
                              client.prepare(data!, item.id);
                              setReviewError(false);
                            } catch {
                              setReviewError(true);
                            }
                          }}
                        >
                          Review {item.displayName}
                        </Button>
                        {block && <p className="templates-muted">{block}</p>}
                      </>
                    )}
                    {ownership === 'synchronization_pending' && (
                      <p className="templates-muted">
                        Ownership is recorded and awaiting verification. Refresh ownership; no new
                        redemption is needed.
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {templates?.length === 0 && (
          <p>
            {ownedOnly
              ? 'No owned templates are currently recorded.'
              : 'No templates are currently listed.'}
          </p>
        )}
        {!data && !query.isPending && (
          <p>Catalogue unavailable until current information can be verified.</p>
        )}
        {data && (
          <p className="templates-muted templates-checked">
            Catalogue checked{' '}
            <time dateTime={data.catalogue.serverTime}>{coinTime(data.catalogue.serverTime)}</time>.
            Refresh before a new review.
          </p>
        )}
      </Panel>
    </div>
  );
}
