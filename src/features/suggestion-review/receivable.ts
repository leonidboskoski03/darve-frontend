import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';

/**
 * Currencies a ready Stripe or PayPal account can receive right now. Only a hint for the
 * accept form: the server re-checks receiving readiness for the chosen currency. Returns
 * null while loading or when either provider could not be read, so no hint is shown.
 */
export function useReceivableCurrencies(session: CreatorSession): string[] | null {
  const [client] = useState(() => createReceivingClient(session));
  const read = useQuery(
    {
      queryKey: client.scope.key(['receiving', 'acceptance-currencies']),
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }) => {
        const [stripe, paypal] = await Promise.all([
          client.stripeStatus(signal),
          client.paypalStatus(signal),
        ]);
        const currencies = new Set<string>();
        for (const { data } of [stripe, paypal])
          if (data.state === 'ready')
            for (const currency of data.currencies) currencies.add(currency);
        return [...currencies];
      },
    },
    client.scope.queryClient,
  );
  return read.isSuccess ? read.data : null;
}
