import { useState } from 'react';
import { createCreatorAccessClient, type Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useCreatorConnections } from './connection-query';
import { chatReadLabel, reasonLabel } from './capability-labels';
import { providers } from './provider-options';

const grantCopy: Record<Connection['grantState'], string> = {
  usable: 'Account linked',
  disconnected: 'Disconnected',
  unknown: 'Connection status unknown',
  expired: 'Connection expired',
  refreshing: 'Verification pending',
  reauthorization_required: 'Reconnect needed',
  revoked: 'Connection revoked',
  unconfigured: 'Provider not configured',
  missing: 'Permission missing',
};

function connectionLabel(connection: Connection) {
  if (connection.grantState !== 'usable') return grantCopy[connection.grantState];
  if (connection.reauthorizationRequired) return grantCopy.reauthorization_required;
  if (!connection.channels.length) return 'Channel verification needed';
  if (connection.capabilities.chatRead.reasonCode === 'PERMISSION_REQUIRED')
    return 'Chat permission needed';
  return grantCopy.usable;
}

export function ConnectionSummary({
  session,
  scope,
  details = false,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  details?: boolean;
}) {
  const [client] = useState(() => createCreatorAccessClient({ origin: session.origin!, session }));
  const query = useCreatorConnections(client, scope);
  const rows = new Map<string, Connection>();
  for (const page of query.data?.pages ?? [])
    for (const row of page.items)
      if ((rows.get(row.id)?.version ?? 0) <= row.version) rows.set(row.id, row);
  return (
    <div aria-live="polite">
      {query.isFetching ? (
        <p>Checking streaming connections…</p>
      ) : query.isError ? (
        <p>Streaming connection status is unavailable.</p>
      ) : rows.size === 0 && !query.hasNextPage ? (
        <p>No streaming accounts are connected.</p>
      ) : (
        <>
          <ul aria-label="Streaming connection status">
            {providers.map(({ id, label }) => {
              const states = [
                ...new Set(
                  [...rows.values()]
                    .filter((row) => row.provider === id)
                    .map((row) =>
                      details
                        ? `${connectionLabel(row)} · Chat reading: ${chatReadLabel(row.capabilities.chatRead)} · DarveBot: ${reasonLabel(row.capabilities.chatWrite)}`
                        : connectionLabel(row),
                    ),
                ),
              ];
              return states.length ? (
                <li key={id}>
                  <strong>{label}</strong> {states.join(' · ')}
                </li>
              ) : null;
            })}
          </ul>
          {query.hasNextPage ? <p>Open Connections to review additional accounts.</p> : null}
        </>
      )}
    </div>
  );
}
