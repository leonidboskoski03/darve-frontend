import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ReceivingError,
  receivingUncertain,
  type StripeReceiving,
  type PayPalReceiving,
  type createReceivingClient,
} from '@/services/receiving/index';

export type Provider = 'stripe' | 'paypal';
export type Flow = Provider | 'stripeExisting';
export type Receiving = StripeReceiving | PayPalReceiving;
export type Client = ReturnType<typeof createReceivingClient>;
export type Reading = { status: Receiving['data']; deadline: number | null };
export const providerName = { stripe: 'Stripe', paypal: 'PayPal' } as const;
export const flowProvider = (flow: Flow): Provider => (flow === 'paypal' ? 'paypal' : 'stripe');
/** Badge label and a one-line explanation for each state, worded for the creator. */
export const statusText: Record<Receiving['data']['state'], [string, string]> = {
  unconfigured: ['Unavailable', 'Payouts aren’t switched on for Darve yet.'],
  not_connected: ['Not connected', 'Link your account so viewers can fund your challenges.'],
  pending: ['In progress', 'Finish the steps on the provider’s page.'],
  reconciliation_required: [
    'Needs a check',
    'Darve couldn’t tell how the last setup ended. Start over to check it.',
  ],
  restricted: ['Details needed', 'A few details are still missing before you can receive.'],
  ready: ['Ready', 'Viewers can fund your challenges through this account.'],
  unavailable: ['Not confirmed', 'The provider didn’t confirm receiving just now.'],
  revoked: ['Disconnected', 'Link an account again to receive payments.'],
};

export function receivingMessage(error: unknown, setup = false) {
  if (error instanceof ReceivingError) {
    if (error.problem.status === 429) return 'Too many attempts — wait a minute.';
    if (error.problem.code === 'STALE_VERSION' || error.problem.code === 'CONFLICT')
      return 'The connection or setup has changed. Check current status and review your next action.';
    if (error.problem.code === 'RECONCILIATION_REQUIRED')
      return 'The provider result needs reconciliation. Check current status before proceeding.';
    if (error.problem.code === 'SETUP_SESSION_MISMATCH')
      return 'This PayPal setup started in another sign-in session. In the PayPal card, open More actions and choose Start over.';
    if (error.problem.code === 'ACCOUNT_IN_USE')
      return 'This PayPal account already receives payments for another Darve account. In the PayPal card, choose Start over under More actions and connect a different account.';
    if (error.problem.status === 401 || error.problem.status === 403)
      return 'Darve could not authorize this receiving action. Check current status and try again.';
  }
  if (receivingUncertain(error))
    return setup
      ? 'Darve couldn’t confirm the setup started. Try again — it won’t start twice.'
      : 'Darve couldn’t confirm the result. Check the status before trying again.';
  return 'Darve couldn’t reach the provider. Try again in a moment.';
}

/**
 * The provider confirmed receiving, but longer ago than the server's freshness window (about 30
 * seconds). The server then reports "unavailable" with that old validUntil; payments still verify
 * live with the provider on their own, so this is not a problem to show as one.
 */
export function staleReading(status: Reading['status']) {
  return status.state === 'unavailable' && status.validUntil !== null;
}

/** Re-verify on return to the page only when the last automatic check is older than this. */
export const RECHECK_MS = 10 * 60_000;

export function useExpired(deadline: number | null) {
  const [elapsed, setElapsed] = useState<number | null>(null);
  useEffect(() => {
    if (deadline === null) return;
    const timer = window.setTimeout(() => setElapsed(deadline), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [deadline]);
  return deadline !== null && deadline === elapsed;
}

export function useReceivingStatus(client: Client, provider: Provider, enabled = true) {
  const { scope } = client;
  return useQuery(
    {
      queryKey: scope.key(['receiving', provider]),
      queryFn: async ({ signal }): Promise<Reading> => {
        const started = Date.now();
        const { data, serverTime } = await (provider === 'stripe'
          ? client.stripeStatus(signal)
          : client.paypalStatus(signal));
        return {
          status: data,
          deadline:
            data.validUntil && (data.state === 'ready' || data.state === 'unavailable')
              ? started + Math.max(0, Date.parse(data.validUntil) - Date.parse(serverTime))
              : null,
        };
      },
      retry: false,
      // A focus re-read only returns the lapsed 30-second window; the page re-verifies itself.
      refetchOnWindowFocus: false,
      enabled,
    },
    scope.queryClient,
  );
}
