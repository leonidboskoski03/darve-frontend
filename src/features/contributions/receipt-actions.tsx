import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import {
  checkoutMessage,
  checkoutUncertain,
  type CaptureAttempt,
  type ContributionRuntime,
  type Receipt,
} from '@/services/contributions/index';

export function ReceiptActions({
  runtime,
  receipt,
  onAcknowledged,
}: {
  runtime: ContributionRuntime;
  receipt: Receipt | undefined;
  onAcknowledged: () => void;
}) {
  const [captureAttempt, setCaptureAttempt] = useState<CaptureAttempt | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const awaiting =
    !!receipt && receipt.paymentStatus === 'unconfirmed' && receipt.state === 'awaiting';
  const retryPreparation =
    receipt?.paymentProvider === 'paypal' &&
    receipt.paymentStatus === 'unconfirmed' &&
    ['unknown', 'creating', 'reconciling'].includes(receipt.state) &&
    receipt.verifiedPayments.length === 0;
  const availability = useQuery(
    {
      queryKey: ['public-challenge', receipt?.publicChallengeId],
      enabled: awaiting || retryPreparation,
      queryFn: ({ signal }) => runtime.challenge(receipt!.publicChallengeId, signal),
      retry: false,
    },
    runtime.publicQueries,
  );
  const resume = useMutation({
    mutationFn: () => runtime.payments.resume(receipt!),
    retry: false,
    onSuccess: (handoff) => {
      if (handoff.available) runtime.payments.follow(handoff);
      else runtime.refreshPrivate();
    },
  });
  const capture = useMutation({
    mutationFn: (attempt: CaptureAttempt) => runtime.payments.capture(attempt),
    retry: false,
    onSuccess: () => {
      onAcknowledged();
      runtime.refreshPrivate();
    },
  });
  const allowed =
    !availability.isFetching &&
    !availability.isError &&
    availability.data?.data.availablePaymentProviders.some(
      (row) => row.provider === receipt?.paymentProvider && row.availability.available,
    );
  if (!awaiting && !retryPreparation) return null;
  const error = capture.error ?? resume.error ?? problem,
    uncertain = checkoutUncertain(error),
    busy = capture.isPending || resume.isPending;
  const providerLabel = receipt?.paymentProvider === 'stripe' ? 'Stripe' : 'PayPal';

  return (
    <section
      className="contribution-checkout contribution-checkout--continue"
      aria-labelledby="continue-payment-heading"
    >
      <h2 id="continue-payment-heading" className="sr-only">
        Continue payment
      </h2>
      <p className="contribution-checkout__lead">
        {retryPreparation
          ? 'PayPal setup didn’t finish. Retry the same checkout.'
          : `Finish this payment with ${providerLabel}.`}
      </p>
      {availability.isFetching && <p role="status">Checking payment availability…</p>}
      {!allowed && !availability.isFetching && (
        <p role="status">Payment isn’t available right now. Refresh this receipt and try again.</p>
      )}
      {allowed && (
        <>
          <Button
            aria-busy={resume.isPending}
            disabled={busy}
            onClick={() => {
              if (!busy) {
                capture.reset();
                setProblem(null);
                resume.mutate();
              }
            }}
          >
            {retryPreparation ? 'Retry PayPal' : `Continue to ${providerLabel}`}
          </Button>
          {awaiting && receipt.paymentProvider === 'paypal' && (
            <Button
              tone="secondary"
              aria-busy={capture.isPending}
              disabled={busy || (!!captureAttempt && !uncertain && !capture.isPending)}
              onClick={() => {
                if (busy) return;
                try {
                  resume.reset();
                  setProblem(null);
                  const attempt = captureAttempt ?? runtime.payments.prepareCapture(receipt);
                  setCaptureAttempt(attempt);
                  capture.mutate(attempt);
                } catch (caught) {
                  setProblem(caught);
                }
              }}
            >
              {captureAttempt ? 'Retry PayPal completion' : 'I already approved on PayPal'}
            </Button>
          )}
        </>
      )}
      {retryPreparation && resume.isSuccess && !resume.data.available && (
        <p role="status">PayPal is still unconfirmed. Check this receipt before trying again.</p>
      )}
      {!!error && <p role="alert">{checkoutMessage(error)}</p>}
      {capture.isSuccess && (
        <p role="status">
          {capture.data.paymentStatus === 'confirmed'
            ? 'Payment confirmed. Refresh for the latest receipt.'
            : 'Payment not confirmed yet. Continue to PayPal first, or refresh this receipt.'}
        </p>
      )}
      {uncertain && (
        <p role="status">
          Keep this page open and retry the same request. Don’t start a new payment.
        </p>
      )}
    </section>
  );
}
