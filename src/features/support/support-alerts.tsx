import { useEffect } from 'react';
import { showToast } from '@/design-system/toast-store';
import type { CreatorSession } from '@/services/creator-session/index';
import { subscribeSupportList } from '@/services/support-live-list/index';

/**
 * Mounted once in the signed-in workspace, outside the Support pages (which update live
 * themselves): a new message from Darve support shows a notification.
 */
export function SupportAlerts({ session, enabled }: { session: CreatorSession; enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    const { scope } = session.getSnapshot();
    return subscribeSupportList({
      origin: session.origin,
      path: '/api/support/tickets/events',
      authority: scope.signal,
      onRefresh: () => undefined,
      onIncoming: () =>
        showToast({
          title: 'New message from Darve support',
          body: 'Open Support to read and reply.',
          tone: 'info',
          duration: 10000,
        }),
      onDenied: () => undefined,
    });
  }, [session, enabled]);
  return null;
}
