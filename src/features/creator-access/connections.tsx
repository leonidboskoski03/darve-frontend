import { TitleRow } from '@/design-system/info-tip';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Cable, Check, Info, RefreshCw, X } from 'lucide-react';
import { ProviderMark } from '@/design-system/provider-mark';
import { Button } from '@/design-system/button';
import { Checkbox } from '@/design-system/checkbox';
import { Dialog } from '@/design-system/dialog';
import { ContentState } from '@/design-system/content-state';
import {
  type CreatorAccessClient,
  type Connection,
  type Provider,
} from '@/services/creator-access/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { AccessError } from './error-message';
import { providers } from './provider-options';
import { useCreatorConnections } from './connection-query';
import { connectionStatus } from './capability-labels';
import { ConnectionCard, type ConnectionAction as Action } from './connection-card';

const purposeCopy: Record<
  Action['kind'],
  { title: string; description: string; allows: string[]; excludes: string[] }
> = {
  identity: {
    title: 'Sign in again',
    description: 'Sign in with the provider again to renew Darve’s access to this account.',
    allows: ['Confirms this is still your account', 'Renews access that expired or was revoked'],
    excludes: ['Posting in your chat', 'Replacing a pinned message'],
  },
  streaming: {
    title: 'Allow chat reading',
    description: 'Darve reads your chat during a collection to gather viewer suggestions.',
    allows: ['Reading chat messages while a collection runs'],
    excludes: ['DarveBot posting in your chat', 'Replacing a pinned message'],
  },
  bot_destination: {
    title: 'Let DarveBot post in chat',
    description:
      'DarveBot is Darve’s own chat account. With your permission it posts short notices in your Twitch chat.',
    allows: [
      'Posting when a collection starts and ends',
      'Posting the chosen challenge with its support link',
    ],
    excludes: [
      'Posting as you',
      'Replacing a pinned message (you choose that for each collection)',
    ],
  },
  unlink: {
    title: 'Disconnect this account?',
    description: 'This ends the provider connection and may sign you out.',
    allows: [],
    excludes: [],
  },
};

function ChannelIdentity({ connection }: { connection: Connection }) {
  const channel = connection.channels[0];
  return (
    <div className="connection-dialog__channel">
      <span className="connection-dialog__mark" data-provider={connection.provider}>
        <ProviderMark provider={connection.provider} size={18} />
      </span>
      {channel?.avatarUrl ? (
        <img
          src={channel.avatarUrl}
          alt=""
          width={28}
          height={28}
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      ) : null}
      <span className="creator-account-name">
        {connection.channels.map((item) => item.displayName ?? 'Connected channel').join(', ') ||
          'Connected account'}
      </span>
    </div>
  );
}
function ActionConfirmation({
  action,
  changed,
  pending,
  error,
  onConfirm,
  onDismiss,
}: {
  action: Action;
  changed: boolean;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onDismiss: () => void;
}) {
  const [botConsent, setBotConsent] = useState(false);
  const copy = purposeCopy[action.kind];
  return (
    <Dialog
      open
      title={copy.title}
      description={copy.description}
      onDismiss={onDismiss}
      className="connection-dialog"
    >
      <ChannelIdentity connection={action.connection} />
      {copy.allows.length || copy.excludes.length ? (
        <div className="connection-dialog__scope">
          {copy.allows.length ? (
            <div>
              <h3>Allows</h3>
              <ul>
                {copy.allows.map((item) => (
                  <li key={item}>
                    <Check size={16} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {copy.excludes.length ? (
            <div>
              <h3>Never allows</h3>
              <ul>
                {copy.excludes.map((item) => (
                  <li key={item} data-excluded="">
                    <X size={16} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      {action.kind === 'unlink' ? (
        <p className="connection-dialog__note">
          Related content can become unavailable. Disconnecting does not refund or move any funding.
        </p>
      ) : null}
      {action.kind === 'bot_destination' &&
      action.connection.capabilities.chatWrite.reasonCode === 'BOT_UNCONFIGURED' ? (
        <p className="connection-dialog__note" data-tone="info">
          <Info size={16} aria-hidden="true" />
          Darve is still setting up DarveBot. Notices start once that setup is finished.
        </p>
      ) : null}
      {action.kind === 'bot_destination' ? (
        <Checkbox card checked={botConsent} disabled={pending} onChange={setBotConsent}>
          Let DarveBot post in this channel.
        </Checkbox>
      ) : null}
      {changed ? (
        <p role="alert">
          This connection changed. Close this dialog and review the current account information
          before confirming again.
        </p>
      ) : null}
      <AccessError error={error} />
      <div className="creator-dialog-actions">
        <Button tone="secondary" disabled={pending} onClick={onDismiss}>
          Cancel
        </Button>
        <Button
          tone={action.kind === 'unlink' ? 'danger' : 'primary'}
          busy={pending}
          disabled={changed || (action.kind === 'bot_destination' && !botConsent)}
          onClick={onConfirm}
        >
          {action.kind === 'unlink' ? 'Disconnect account' : 'Continue to provider'}
        </Button>
      </div>
    </Dialog>
  );
}

export function Connections({
  client,
  snapshot,
}: {
  client: CreatorAccessClient;
  snapshot: CreatorSnapshot;
}) {
  const query = useCreatorConnections(client, snapshot.scope);
  const [action, setAction] = useState<Action | null>(null);
  const authorization = useMutation({
    mutationFn: ({
      provider,
      connection,
      purpose,
    }: {
      provider: Provider;
      connection?: Connection;
      purpose?: Exclude<Action['kind'], 'unlink'>;
    }) =>
      client.authorize(
        provider,
        connection
          ? {
              intent: 'reauthorize',
              connectionId: connection.id,
              authorizationPurpose: purpose ?? 'identity',
              returnPath: '/integrations',
            }
          : { intent: 'link', connectionId: null, returnPath: '/integrations' },
      ),
    retry: false,
  });
  const unlink = useMutation({
    mutationFn: (connection: Connection) => client.unlink(connection),
    retry: false,
    onError: () => {
      void query.refetch();
    },
  });
  const pending = authorization.isPending || authorization.isSuccess || unlink.isPending;
  const rows = new Map<string, Connection>();
  for (const page of query.data?.pages ?? [])
    for (const row of page.items)
      if ((rows.get(row.id)?.version ?? 0) <= row.version) rows.set(row.id, row);
  const connections = [...rows.values()];
  const changed =
    action !== null && rows.get(action.connection.id)?.version !== action.connection.version;
  const selectAction = (next: Action) => {
    authorization.reset();
    unlink.reset();
    setAction(next);
  };
  const states = connections.map(connectionStatus);
  const ready = states.filter((state) => state.ready).length;
  const nextStep = ready
    ? 'Open your dashboard to choose a ready channel.'
    : states.some((state) => state.command === 'identity')
      ? 'Sign in again on the account you stream on.'
      : states.some((state) => state.command === 'streaming')
        ? 'Allow chat reading for the account you stream on.'
        : states.some((state) => state.command === 'bot_destination')
          ? 'Let DarveBot post in your Twitch chat.'
          : query.hasNextPage
            ? 'Load more accounts to see their status.'
            : states.some((state) => !state.collapse)
              ? 'Open your dashboard while live to check your stream and chat.'
              : connections.length
                ? 'Refresh your account status when you’re ready to check again.'
                : 'Connect the account you stream on.';
  const refresh = () => {
    void query.refetch();
  };

  return (
    <section className="creator-connections" aria-labelledby="connections-title">
      <TitleRow
        topic="connections"
        info="Darve checks live chat and DarveBot posting separately from account access. Payment readiness is shown in Payouts. Pin replacement is a separate choice for each collection."
      >
        <h1 id="connections-title">Your streaming accounts</h1>
      </TitleRow>
      {query.isError ? (
        <ContentState
          kind="error"
          level={2}
          title="Account connections could not be loaded"
          action={
            <Button tone="secondary" busy={query.isFetching} onClick={refresh}>
              <RefreshCw size={16} aria-hidden="true" />
              Retry
            </Button>
          }
        >
          <AccessError error={query.error} />
        </ContentState>
      ) : (
        <>
          <div
            className="connection-overview"
            data-tone={ready ? 'success' : 'neutral'}
            aria-live="polite"
          >
            <span className="connection-overview__icon">
              <Cable size={20} aria-hidden="true" />
            </span>
            <div>
              <h2>
                {query.isPending
                  ? 'Checking streaming accounts'
                  : `${ready} ${ready === 1 ? 'account' : 'accounts'} ready for collection`}
              </h2>
              <p>
                {query.isPending ? 'Connection status will appear here when it loads.' : nextStep}
              </p>
            </div>
          </div>
          <div className="creator-connection-grid" aria-busy={query.isPending}>
            {providers.map(({ id, label }) => (
              <ConnectionCard
                key={id}
                provider={id}
                label={label}
                accounts={connections.filter((connection) => connection.provider === id)}
                checking={query.isPending}
                refreshing={query.isFetching}
                moreAccounts={query.hasNextPage}
                pending={pending}
                onConnect={() => authorization.mutate({ provider: id })}
                onRefresh={refresh}
                onSelect={selectAction}
              />
            ))}
          </div>
          {query.hasNextPage ? (
            <Button
              tone="secondary"
              busy={query.isFetchingNextPage}
              onClick={() => {
                void query.fetchNextPage();
              }}
            >
              Load more accounts
            </Button>
          ) : null}
        </>
      )}
      {!action ? (
        <AccessError error={authorization.error} />
      ) : (
        <ActionConfirmation
          key={`${action.connection.id}:${action.connection.version}:${action.kind}`}
          action={action}
          changed={changed}
          pending={pending}
          error={action.kind === 'unlink' ? unlink.error : authorization.error}
          onDismiss={() => {
            if (!pending) setAction(null);
          }}
          onConfirm={() => {
            if (changed || pending) return;
            if (action.kind === 'unlink') unlink.mutate(action.connection);
            else
              authorization.mutate({
                provider: action.connection.provider,
                connection: action.connection,
                purpose: action.kind,
              });
          }}
        />
      )}
    </section>
  );
}
