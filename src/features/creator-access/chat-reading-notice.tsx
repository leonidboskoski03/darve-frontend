import { useState } from 'react';
import { NavigationLink } from '@/design-system/navigation-link';
import { createCreatorAccessClient, type Connection } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useCreatorConnections } from './connection-query';
import { hasAccess } from './capability-labels';

/**
 * Shown only when no streaming connection lets Darve read chat yet, because
 * viewers' #darve ideas depend on it. Renders nothing otherwise.
 */
export function ChatReadingNotice({
  session,
  scope,
  className,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  className?: string;
}) {
  const [client] = useState(() => createCreatorAccessClient({ origin: session.origin!, session }));
  const query = useCreatorConnections(client, scope);
  if (!query.isSuccess) return null;
  const rows: Connection[] = query.data.pages.flatMap((page) => page.items);
  if (rows.some((row) => row.grantState === 'usable' && hasAccess(row.capabilities.chatRead)))
    return null;
  return (
    <div className={className} role="status">
      <p>
        <strong>Chat reading is not on yet.</strong> Darve needs it to pick up viewers&apos;{' '}
        <strong>#darve</strong> ideas.
      </p>
      <NavigationLink to="/integrations">Turn on chat reading</NavigationLink>
    </div>
  );
}
