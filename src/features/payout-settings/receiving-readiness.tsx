import { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { ReadyRow, type ReadyState } from '@/design-system/ready-row';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import { providerName, staleReading, useReceivingStatus, type Provider } from './model';

/** Checklist row: can viewers pay through at least one connected payment provider? */
export function ReceivingReadiness({
  session,
  onState,
}: {
  session: CreatorSession;
  onState: (state: ReadyState) => void;
}) {
  const [client] = useState(() => createReceivingClient(session));
  const stripe = useReceivingStatus(client, 'stripe');
  const paypal = useReceivingStatus(client, 'paypal');
  const readings: [Provider, typeof stripe][] = [
    ['stripe', stripe],
    ['paypal', paypal],
  ];
  const ready = readings
    .filter(([, query]) => {
      const status = query.data?.status;
      return !!status && (status.state === 'ready' || staleReading(status));
    })
    .map(([provider]) => providerName[provider]);
  const state: ReadyState = ready.length
    ? 'ready'
    : readings.some(([, query]) => query.isPending)
      ? 'checking'
      : readings.every(([, query]) => query.isError)
        ? 'unknown'
        : 'todo';
  useEffect(() => onState(state), [state, onState]);
  return (
    <ReadyRow
      icon={CreditCard}
      title="Payments"
      state={state}
      detail={
        state === 'ready'
          ? `${ready.join(' and ')} ready`
          : state === 'checking'
            ? 'Checking payment providers…'
            : state === 'unknown'
              ? 'Status unavailable right now'
              : 'Connect Stripe or PayPal'
      }
      action={{ to: '/account/payments', label: state === 'unknown' ? 'Check' : 'Set up' }}
    />
  );
}
