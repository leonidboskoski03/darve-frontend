import { useState } from 'react';
import { StatusBadge } from '@/design-system/status-badge';
import { timeAgo } from '@/shared/creator-time';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import {
  providerName,
  statusText,
  staleReading,
  useReceivingStatus,
  type Client,
  type Provider,
} from './model';

function ProviderStatus({ client, provider }: { client: Client; provider: Provider }) {
  const query = useReceivingStatus(client, provider);
  const status = query.data?.status;
  const state = status?.state;
  // An older provider confirmation is still the account's last known state; payments re-verify.
  const stale = !!status && staleReading(status);
  const verified = state === 'ready' || stale;
  const label = query.isFetching
    ? 'Checking status'
    : query.isError || !state
      ? 'Status unavailable'
      : stale
        ? status.observedAt
          ? 'Verified ' + timeAgo(Date.parse(status.observedAt), query.dataUpdatedAt)
          : 'Verified earlier'
        : statusText[state][0];
  return (
    <li>
      <strong>{providerName[provider]}</strong>{' '}
      <StatusBadge tone={!query.isFetching && !query.isError && verified ? 'success' : 'neutral'}>
        {label}
      </StatusBadge>
    </li>
  );
}

export function ReceivingStatusSummary({ session }: { session: CreatorSession }) {
  const [client] = useState(() => createReceivingClient(session));
  return (
    <ul aria-label="Test receiving status" aria-live="polite">
      <ProviderStatus client={client} provider="stripe" />
      <ProviderStatus client={client} provider="paypal" />
    </ul>
  );
}
