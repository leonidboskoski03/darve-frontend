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
export const hasAccess = (value: Capability) =>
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
