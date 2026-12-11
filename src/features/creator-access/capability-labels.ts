import type { Connection } from '@/services/creator-access/index';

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
  'CONNECTION_UNLINKED',
  'NOT_IMPLEMENTED',
]);
const waitingForStream = new Set<ReasonCode>([
  'NOT_STARTED',
  'OFFLINE',
  'LIVE_CONTEXT_UNAVAILABLE',
  'COLLECTOR_NOT_STARTED',
]);
export const hasAccess = (value: Capability) =>
  value.available || !value.reasonCode || !accessNeeded.has(value.reasonCode);

const reasonLabels: Partial<Record<ReasonCode, string>> = {
  PROVIDER_UNCONFIGURED: 'Provider not configured',
  PERMISSION_REQUIRED: 'Permission needed',
  REAUTHORIZATION_REQUIRED: 'Reconnect needed',
  TOKEN_REVOKED: 'Reconnect needed',
  TOKEN_EXPIRED: 'Renews when used',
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
export const reasonLabel = (value: Capability) =>
  value.available
    ? 'Available'
    : ((value.reasonCode ? reasonLabels[value.reasonCode] : undefined) ?? 'Currently unavailable');
// Chat reading: once access is granted, say so instead of a bare "unavailable".
export const chatReadLabel = (value: Capability) =>
  value.available
    ? 'Ready'
    : hasAccess(value) && value.reasonCode && waitingForStream.has(value.reasonCode)
      ? 'Allowed · starts when you go live'
      : hasAccess(value)
        ? `Allowed · ${reasonLabel(value).toLowerCase()}`
        : reasonLabel(value);

export type ConnectionCommand = 'identity' | 'streaming' | 'bot_destination' | 'unlink';

export const connectionCommandLabel = {
  identity: 'Sign in again',
  streaming: 'Allow chat reading',
  bot_destination: 'Let DarveBot post in chat',
  unlink: 'Disconnect',
} satisfies Record<ConnectionCommand, string>;

export function connectionStatus(connection: Connection): {
  label: string;
  message: string;
  tone: 'warning' | 'neutral' | 'info' | 'success';
  command?: Exclude<ConnectionCommand, 'unlink'>;
  collapse?: boolean;
  /** Tag for every permission row when the account itself is on hold. */
  held?: string;
  ready?: boolean;
} {
  const { grantState, reauthorizationRequired, channels, capabilities } = connection;
  const { chatRead, chatWrite, liveContext } = capabilities;
  if (
    reauthorizationRequired ||
    ['disconnected', 'reauthorization_required', 'revoked', 'missing'].includes(grantState)
  )
    return {
      label: 'Needs reconnect',
      message: 'Reconnect this account to restore access to its channel.',
      tone: 'warning',
      command: 'identity',
      collapse: true,
    };
  // An expired access token is normal: the backend renews it from the stored refresh grant the next
  // time Darve uses the account, and only asks for a new sign-in if that renewal fails.
  if (grantState === 'expired')
    return {
      label: 'Connected',
      message: 'Darve renews access automatically the next time it uses this account.',
      tone: 'info',
      collapse: true,
      held: 'Renews when used',
    };
  if (grantState === 'unconfigured')
    return {
      label: 'Unavailable',
      message: 'Darve hasn’t configured access to this provider yet.',
      tone: 'neutral',
      collapse: true,
    };
  if (grantState === 'refreshing' || grantState === 'unknown')
    return {
      label: grantState === 'refreshing' ? 'Checking' : 'Unconfirmed',
      message: 'Refresh the card to see whether the provider has confirmed access.',
      tone: 'info',
      collapse: true,
    };
  if (chatRead.reasonCode === 'PERMISSION_REQUIRED' || chatRead.reasonCode === 'GRANT_MISSING')
    return {
      label: 'Chat access needed',
      message: 'Allow Darve to read chat so viewer suggestions can reach your collection.',
      tone: 'warning',
      command: 'streaming',
    };
  const ready = channels.length > 0 && chatRead.available && liveContext.available;
  if (connection.provider === 'twitch' && chatWrite.reasonCode === 'BOT_DESTINATION_DENIED')
    return {
      label: 'Notices need access',
      message: 'Let DarveBot post collection notices in this channel.',
      tone: 'warning',
      command: 'bot_destination',
      ready,
    };
  if (ready)
    return {
      label: 'Ready',
      message: 'Darve can see your live stream and read its chat.',
      tone: 'success',
      ready,
    };
  if (!channels.length)
    return {
      label: 'Channel unconfirmed',
      message: 'Refresh after your provider has verified a channel for this account.',
      tone: 'info',
    };
  if (liveContext.reasonCode === 'OFFLINE' || liveContext.reasonCode === 'NOT_STARTED')
    return {
      label: 'Waiting for stream',
      message: 'Go live on this channel so Darve can check the stream and chat.',
      tone: 'neutral',
    };
  return {
    label: 'Connected',
    message: 'Open your dashboard while live to check the stream and chat.',
    tone: 'info',
  };
}

export function capabilityChip(key: 'chatRead' | 'chatWrite' | 'liveContext', value: Capability) {
  if (value.available)
    return {
      label: { chatRead: 'Reading now', chatWrite: 'Can post', liveContext: 'Live' }[key],
      tone: 'success',
    } as const;
  if (value.reasonCode === 'BOT_UNCONFIGURED')
    return { label: 'Coming soon', tone: 'neutral' } as const;
  if (value.reasonCode === 'BOT_REAUTHORIZATION_REQUIRED')
    return { label: 'Darve setup needed', tone: 'neutral' } as const;
  if (value.reasonCode === 'BOT_DESTINATION_DENIED' || !hasAccess(value))
    return { label: reasonLabel(value), tone: 'neutral' } as const;
  if (value.reasonCode === 'OFFLINE') return { label: 'Offline', tone: 'neutral' } as const;
  if (waitingForStream.has(value.reasonCode))
    return {
      label: key === 'chatRead' ? 'Waiting for chat' : 'Waiting for stream',
      tone: 'neutral',
    } as const;
  if (value.reasonCode === 'CONTEXT_STALE' || value.reasonCode === 'CONTEXT_AMBIGUOUS')
    return { label: 'Not checked', tone: 'info' } as const;
  if (value.reasonCode === 'COLLECTOR_CONNECTING' || value.reasonCode === 'COLLECTOR_DISCONNECTED')
    return { label: 'Connecting', tone: 'info' } as const;
  if (value.reasonCode === 'GRANT_REFRESHING') return { label: 'Checking', tone: 'info' } as const;
  return { label: reasonLabel(value), tone: 'neutral' } as const;
}
