import type { ReactNode } from 'react';
import { ArrowRight, Bot, MessageSquare, Radio, RefreshCw } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { ActionMenu } from '@/design-system/action-menu';
import { Badge } from '@/design-system/badge';
import { Button } from '@/design-system/button';
import { IconButton } from '@/design-system/icon-button';
import { ProviderMark } from '@/design-system/provider-mark';
import type { Connection, Provider } from '@/services/creator-access/index';
import {
  capabilityChip,
  connectionCommandLabel,
  connectionStatus,
  hasAccess,
  type ConnectionCommand,
} from './capability-labels';

export type ConnectionAction = { connection: Connection; kind: ConnectionCommand };

const timestamp = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const permissions = [
  {
    key: 'chatRead',
    label: 'Read chat',
    purpose: 'Collects viewer suggestions.',
    Icon: MessageSquare,
  },
  {
    key: 'chatWrite',
    label: 'Chat announcements',
    purpose: 'DarveBot tells chat when a collection opens, closes, and which challenge you picked.',
    Icon: Bot,
  },
  {
    key: 'liveContext',
    label: 'Live stream detection',
    purpose: 'Finds the current live stream.',
    Icon: Radio,
  },
] as const;

function ChannelNames({ connection }: { connection: Connection }) {
  if (!connection.channels.length) return <span>Channel unconfirmed</span>;
  return (
    <ul className="connection-channels">
      {connection.channels.map(({ id, displayName, avatarUrl }) => (
        <li key={id}>
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt=""
              width={24}
              height={24}
              loading="lazy"
              referrerPolicy="no-referrer"
            />
          ) : null}
          <span title={displayName ?? undefined}>{displayName ?? 'Connected channel'}</span>
        </li>
      ))}
    </ul>
  );
}

// `held` replaces every chip when the account itself is blocked (reconnect, unconfigured, unconfirmed);
// without a connection the rows only describe what Darve will use.
function PermissionRows({
  connection,
  held,
}: {
  connection?: Connection;
  held?: string | undefined;
}) {
  return (
    <dl className="connection-permissions" data-muted={!connection || held ? '' : undefined}>
      {permissions.map(({ key, label, purpose, Icon }) => {
        const value = connection?.capabilities[key];
        const chip = held
          ? ({ label: held, tone: 'neutral' } as const)
          : value
            ? capabilityChip(key, value)
            : null;
        return (
          <div key={key}>
            <dt>
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </dt>
            <dd>
              {key === 'chatWrite' && value?.reasonCode === 'BOT_UNCONFIGURED' && !held
                ? 'DarveBot will announce collections in chat once Darve finishes setting it up.'
                : purpose}
            </dd>
            {chip ? (
              <dd className="connection-permissions__status">
                <Badge size="sm" tone={chip.tone}>
                  {chip.label}
                </Badge>
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

function AccountDetails({
  connection,
  named,
  pending,
  refresh,
  onSelect,
}: {
  connection: Connection;
  named: boolean;
  pending: boolean;
  refresh: ReactNode;
  onSelect: (action: ConnectionAction) => void;
}) {
  const status = connectionStatus(connection);
  // Only actions the account needs right now; a healthy account keeps just Disconnect.
  const commands: ConnectionCommand[] = [];
  if (status.collapse) commands.push('identity');
  else {
    if (!hasAccess(connection.capabilities.chatRead)) commands.push('streaming');
    if (
      connection.provider === 'twitch' &&
      connection.capabilities.chatWrite.reasonCode === 'BOT_DESTINATION_DENIED'
    )
      commands.push('bot_destination');
  }
  commands.push('unlink');
  const select = (kind: ConnectionCommand) => onSelect({ connection, kind });
  const actions = commands
    .filter((kind) => kind !== status.command)
    .map((kind) => ({
      label: connectionCommandLabel[kind],
      danger: kind === 'unlink',
      onSelect: () => select(kind),
    }));
  const primary = status.command;
  return (
    <div className="connection-account">
      {named ? <ChannelNames connection={connection} /> : null}
      <p className="connection-panel" data-tone={status.tone}>
        {status.message}
      </p>
      <PermissionRows
        connection={connection}
        held={
          status.collapse ? (status.held ?? (status.command ? 'Paused' : status.label)) : undefined
        }
      />
      {connection.observedAt ? (
        <p className="connection-observed">
          Last observed{' '}
          <time dateTime={connection.observedAt}>
            {timestamp.format(new Date(connection.observedAt))}
          </time>
        </p>
      ) : null}
      <footer className="connection-footer">
        {primary ? (
          <Button disabled={pending} onClick={() => select(primary)}>
            {connectionCommandLabel[primary]}
          </Button>
        ) : !status.collapse && connection.channels.length > 0 ? (
          <ActionLink href="/dashboard">Open Dashboard</ActionLink>
        ) : null}
        <div className="connection-footer__tools">
          {refresh}
          <ActionMenu label="More actions" actions={actions} disabled={pending} />
        </div>
      </footer>
    </div>
  );
}

export function ConnectionCard({
  provider,
  label,
  accounts,
  checking,
  refreshing,
  moreAccounts,
  pending,
  onConnect,
  onRefresh,
  onSelect,
}: {
  provider: Provider;
  label: string;
  accounts: Connection[];
  checking: boolean;
  refreshing: boolean;
  moreAccounts: boolean;
  pending: boolean;
  onConnect: () => void;
  onRefresh: () => void;
  onSelect: (action: ConnectionAction) => void;
}) {
  const first = accounts[0];
  const status = first
    ? connectionStatus(first)
    : checking || moreAccounts
      ? { label: 'Checking', tone: 'info' as const }
      : { label: 'Not connected', tone: 'neutral' as const };
  const refresh = (
    <IconButton label={`Refresh ${label} status`} busy={refreshing} onClick={onRefresh}>
      <RefreshCw size={16} aria-hidden="true" />
    </IconButton>
  );
  return (
    <section
      className="connection-card"
      aria-labelledby={`provider-${provider}`}
      data-tone={status.tone}
    >
      <header className="connection-card__header">
        <div className="connection-card__mark" data-provider={provider}>
          <ProviderMark provider={provider} size={23} />
        </div>
        <div className="connection-card__title">
          <h2 id={`provider-${provider}`}>{label}</h2>
          {accounts.length === 1 && first ? <ChannelNames connection={first} /> : null}
        </div>
        <Badge tone={status.tone} dot>
          {accounts.length > 1 ? `${accounts.length} accounts` : status.label}
        </Badge>
      </header>
      {first ? (
        accounts.map((connection) => (
          <AccountDetails
            key={connection.id}
            connection={connection}
            named={accounts.length > 1}
            pending={pending}
            refresh={refresh}
            onSelect={onSelect}
          />
        ))
      ) : (
        <div className="connection-account">
          <p className="connection-panel" data-tone={status.tone}>
            {checking
              ? 'Darve is loading your streaming accounts.'
              : moreAccounts
                ? 'Load more accounts to check this provider.'
                : `Connect ${label} to collect suggestions from its chat.`}
          </p>
          <PermissionRows />
          <footer className="connection-footer">
            <Button disabled={pending || checking || moreAccounts} onClick={onConnect}>
              Connect {label} <ArrowRight size={16} aria-hidden="true" />
            </Button>
            <div className="connection-footer__tools">{refresh}</div>
          </footer>
        </div>
      )}
    </section>
  );
}
