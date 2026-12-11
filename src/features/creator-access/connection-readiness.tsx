import { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { ReadyRow, type ReadyState } from '@/design-system/ready-row';
import { createCreatorAccessClient, type Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useCreatorConnections } from './connection-query';
import { providers } from './provider-options';

/** A streaming account Darve can read chat from right now. */
function usable(row: Connection) {
  return (
    row.grantState === 'usable' &&
    !row.reauthorizationRequired &&
    row.channels.length > 0 &&
    row.capabilities.chatRead.reasonCode !== 'PERMISSION_REQUIRED'
  );
}

/** Checklist row: is at least one streaming account linked and able to read chat? */
export function ConnectionReadiness({
  session,
  scope,
  onState,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  onState: (state: ReadyState) => void;
}) {
  const [client] = useState(() => createCreatorAccessClient({ origin: session.origin!, session }));
  const query = useCreatorConnections(client, scope);
  const rows = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.items).map((row) => [row.id, row]),
    ).values(),
  ];
  const ready = providers.filter(({ id }) =>
    rows.some((row) => row.provider === id && usable(row)),
  );
  const state: ReadyState = query.isPending
    ? 'checking'
    : query.isError
      ? 'unknown'
      : ready.length
        ? 'ready'
        : 'todo';
  useEffect(() => onState(state), [state, onState]);
  return (
    <ReadyRow
      icon={Radio}
      title="Streaming connection"
      state={state}
      detail={
        state === 'checking'
          ? 'Checking your accounts…'
          : state === 'unknown'
            ? 'Status unavailable right now'
            : ready.length
              ? `${ready.map(({ label }) => label).join(', ')} connected`
              : rows.length
                ? 'Reconnect your streaming account'
                : 'Connect Twitch, YouTube or Kick'
      }
      action={{ to: '/integrations', label: state === 'unknown' ? 'Check' : 'Set up' }}
    />
  );
}
