import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Bot, Check } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { ProviderMark } from '@/design-system/provider-mark';
import { LoadingState } from '@/design-system/loading-state';
import { ContentState } from '@/design-system/content-state';
import { StatusBadge } from '@/design-system/status-badge';
import {
  type CreatorAccessClient,
  type Connection,
  type Provider,
} from '@/services/creator-access/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { AccessError } from './error-message';
import { providers } from './provider-options';
import { useCreatorConnections } from './connection-query';

type Action = {
  connection: Connection;
  kind: 'identity' | 'streaming' | 'bot_destination' | 'unlink';
};
const purposeCopy = {
  identity: {
    title: 'Reconnect your account',
    description:
      'Confirm the identity of this provider account. This does not request posting or pin-replacement permission.',
  },
  streaming: {
    title: 'Allow chat reading',
    description:
      'Allow Darve to read chat for this connected account. This does not authorize DarveBot to post or replace a pinned message.',
  },
  bot_destination: {
    title: 'Allow DarveBot notices',
    description:
      'Allow DarveBot to post collection notices to this Twitch channel. The separate DarveBot account must also be configured. This does not allow replacing a pinned message; that choice is made separately for each collection.',
  },
  unlink: {
    title: 'Disconnect this account?',
    description:
      'This ends the provider connection and may sign you out. Related content can become unavailable. This action does not confirm a refund or transfer funding.',
  },
};
type Capability = Connection['capabilities']['chatRead'];
type ReasonCode = NonNullable<Capability['reasonCode']>;

// Codes meaning the creator still has to grant or renew access. Every other
// unavailable code means access is granted and Darve is waiting on the stream.
const accessNeeded = new Set<ReasonCode>([
  'PROVIDER_UNCONFIGURED',
  'PERMISSION_REQUIRED',
  'REAUTHORIZATION_REQUIRED',
  'GRANT_MISSING',
  'TOKEN_REVOKED',
  'TOKEN_EXPIRED',
  'CONNECTION_UNLINKED',
  'NOT_IMPLEMENTED',
]);
const waitingForStream = new Set<ReasonCode>([
  'NOT_STARTED',
  'OFFLINE',
  'LIVE_CONTEXT_UNAVAILABLE',
  'COLLECTOR_NOT_STARTED',
]);
const hasAccess = (value: Capability) =>
  value.available || !value.reasonCode || !accessNeeded.has(value.reasonCode);

const reasonLabels: Partial<Record<ReasonCode, string>> = {
  PROVIDER_UNCONFIGURED: 'Provider not configured',
  PERMISSION_REQUIRED: 'Permission needed',
  REAUTHORIZATION_REQUIRED: 'Reconnect needed',
  TOKEN_REVOKED: 'Reconnect needed',
  TOKEN_EXPIRED: 'Reconnect needed',
  GRANT_MISSING: 'Permission missing',
  GRANT_REFRESHING: 'Refreshing permission',
  BOT_UNCONFIGURED: 'Not active yet · Darve is still setting up DarveBot',
  BOT_REAUTHORIZATION_REQUIRED: 'DarveBot needs reconnecting',
  BOT_DESTINATION_DENIED: 'Channel permission needed',
  NOT_IMPLEMENTED: 'Unavailable',
  NOT_STARTED: 'Checked when you go live',
  OFFLINE: 'Channel is offline',
  LIVE_CONTEXT_UNAVAILABLE: 'Checked when you go live',
  COLLECTOR_NOT_STARTED: 'Checked when collection starts',
  COLLECTOR_CONNECTING: 'Connecting to chat',
  COLLECTOR_DISCONNECTED: 'Reconnecting to chat',
  CONTEXT_STALE: 'Checking your stream',
  CONTEXT_AMBIGUOUS: 'Checking your stream',
  PROVIDER_UNAVAILABLE: 'Provider temporarily unavailable',
  PROVIDER_RATE_LIMITED: 'Provider busy, retrying',
};
const reasonLabel = (value: Capability) =>
  value.available
    ? 'Available'
    : ((value.reasonCode ? reasonLabels[value.reasonCode] : undefined) ?? 'Currently unavailable');
// Chat reading: once access is granted, say so instead of a bare "unavailable".
function capabilityTone(value: Capability): 'ready' | 'wait' | 'off' {
  if (value.available) return 'ready';
  return hasAccess(value) ? 'wait' : 'off';
}

function streamReadiness(connection: Connection) {
  const chat = connection.capabilities.chatRead;
  const live = connection.capabilities.liveContext;
  if (connection.grantState !== 'usable') {
    return {
      tone: 'warning' as const,
      label: connection.grantState === 'unknown' ? 'Status unknown' : 'Needs attention',
    };
  }
  if (chat.available && (live.available || hasAccess(live))) {
    return { tone: 'success' as const, label: 'Ready to stream ✓' };
  }
  if (!hasAccess(chat)) {
    return { tone: 'warning' as const, label: 'Allow chat reading to continue' };
  }
  return { tone: 'warning' as const, label: 'Almost ready — check details' };
}

const chatReadLabel = (value: Capability) =>
  value.available
    ? 'Ready'
    : hasAccess(value) && value.reasonCode && waitingForStream.has(value.reasonCode)
      ? 'Allowed · starts when you go live'
      : hasAccess(value)
        ? `Allowed · ${reasonLabel(value).toLowerCase()}`
        : reasonLabel(value);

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
    <Dialog open title={copy.title} description={copy.description} onDismiss={onDismiss}>
      <p className="creator-account-name">
        {action.connection.channels
          .map((channel) => channel.displayName ?? 'Connected channel')
          .join(', ') || 'Connected account'}
      </p>
      {action.kind === 'bot_destination' ? (
        <label className="creator-checkbox">
          <input
            type="checkbox"
            checked={botConsent}
            disabled={pending}
            onChange={(event) => setBotConsent(event.currentTarget.checked)}
          />
          <span>Allow DarveBot notices on this channel.</span>
        </label>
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
  return (
    <section className="creator-connections" aria-labelledby="connections-title">
      <div className="creator-connections__header">
        <div>
          <h1 id="connections-title">Your streaming accounts</h1>
          <p className="creator-description">
            Manage account identity and permissions separately. Availability below comes from the
            server.
          </p>
        </div>
      </div>
      {query.isPending ? (
        <LoadingState label="Loading provider connections" />
      ) : query.isError ? (
        <ContentState kind="error" title="Account connections could not be loaded">
          <AccessError error={query.error} />
        </ContentState>
      ) : (
        <>
          <div className="creator-connection-grid">
            {providers.map((provider) => {
              const accounts = connections.filter(
                (connection) => connection.provider === provider.id,
              );
              return (
                <section
                  className="creator-card creator-provider-card"
                  aria-labelledby={`provider-${provider.id}`}
                  key={provider.id}
                >
                  <header>
                    <ProviderMark provider={provider.id} size={26} />
                    <h2 id={`provider-${provider.id}`}>{provider.label}</h2>
                  </header>
                  {accounts.length === 0 ? (
                    <>
                      <p className="creator-description">
                        {query.hasNextPage
                          ? 'Load more accounts to check this provider.'
                          : 'No account is connected.'}
                      </p>
                      <Button
                        tone="secondary"
                        disabled={pending || query.hasNextPage}
                        onClick={() => authorization.mutate({ provider: provider.id })}
                      >
                        Connect {provider.label}
                        <ArrowRight size={16} aria-hidden="true" />
                      </Button>
                    </>
                  ) : (
                    accounts.map((connection) => (
                      <div className="creator-connected-account" key={connection.id}>
                        <p className="creator-account-name">
                          {connection.channels
                            .map((channel) => channel.displayName ?? 'Connected channel')
                            .join(', ') || 'Connected account'}
                        </p>
                        {(() => {
                          const readiness = streamReadiness(connection);
                          return (
                            <>
                              <StatusBadge tone={readiness.tone}>{readiness.label}</StatusBadge>
                              <details className="creator-capabilities">
                                <summary>Details</summary>
                                <dl>
                                  {(
                                    [
                                      [
                                        'Chat reading',
                                        chatReadLabel(connection.capabilities.chatRead),
                                        capabilityTone(connection.capabilities.chatRead),
                                      ],
                                      [
                                        'DarveBot posting',
                                        reasonLabel(connection.capabilities.chatWrite),
                                        capabilityTone(connection.capabilities.chatWrite),
                                      ],
                                      [
                                        'Live context',
                                        reasonLabel(connection.capabilities.liveContext),
                                        capabilityTone(connection.capabilities.liveContext),
                                      ],
                                    ] as const
                                  ).map(([label, value, tone]) => (
                                    <div className="creator-capability" key={label}>
                                      <dt>{label}</dt>
                                      <dd>
                                        <span
                                          className={
                                            'creator-capability__dot creator-capability__dot--' +
                                            tone
                                          }
                                          aria-hidden="true"
                                        />
                                        {value}
                                      </dd>
                                    </div>
                                  ))}
                                </dl>
                              </details>
                            </>
                          );
                        })()}
                        <div className="creator-account-actions">
                          <Button
                            tone="secondary"
                            disabled={pending}
                            onClick={() => selectAction({ connection, kind: 'identity' })}
                          >
                            Reconnect account
                          </Button>
                          {hasAccess(connection.capabilities.chatRead) ? null : (
                            <Button
                              tone="secondary"
                              disabled={pending}
                              onClick={() => selectAction({ connection, kind: 'streaming' })}
                            >
                              Allow chat reading
                            </Button>
                          )}
                          {provider.id === 'twitch' ? (
                            <Button
                              tone="secondary"
                              disabled={pending}
                              onClick={() => selectAction({ connection, kind: 'bot_destination' })}
                            >
                              <Bot size={16} aria-hidden="true" />
                              Allow DarveBot notices
                            </Button>
                          ) : null}
                          <Button
                            tone="quiet"
                            disabled={pending}
                            onClick={() => selectAction({ connection, kind: 'unlink' })}
                          >
                            Disconnect
                          </Button>
                        </div>
                      </div>
                    ))
                  )}
                </section>
              );
            })}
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
          <p className="creator-note">
            <Check size={16} aria-hidden="true" />A connected account is not proof of live chat,
            posting or payment readiness. Pin replacement is a separate choice when starting a
            collection.
          </p>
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
