import { useState } from 'react';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import { useReceivingStatus } from './model';

export function usePayoutSetupProgress(session: CreatorSession, enabled: boolean) {
  const [client] = useState(() => createReceivingClient(session));
  const stripe = useReceivingStatus(client, 'stripe', enabled);
  const paypal = useReceivingStatus(client, 'paypal', enabled);
  return {
    loading: enabled && (stripe.isPending || paypal.isPending),
    connected: [stripe, paypal].some(
      (query) => query.isSuccess && query.data.status.state === 'ready',
    ),
  };
}
