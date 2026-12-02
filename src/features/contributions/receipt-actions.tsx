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
  const [reviewed, setReviewed] = useState(false),
    [captureConfirmed, setCaptureConfirmed] = useState(false),
    [captureAttempt, setCaptureAttempt] = useState<CaptureAttempt | null>(null),
    [problem, setProblem] = useState<unknown>(null);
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
  return (
    <section
      className="contribution-checkout contribution-checkout--continue"
      aria-labelledby="continue-payment-heading"
    >
      <h2 id="continue-payment-heading">Continue this checkout</h2>
      <p className="contribution-checkout__lead">
        {retryPreparation
          ? 'PayPal preparation is unconfirmed. Review the amount, fee and terms above before retrying this same checkout.'
          : 'Review the amount, fee and terms above. Continuing rechecks this same checkout — it does not create a replacement.'}
      </p>
      {availability.isFetching && <p role="status">Checking current payment availability…</p>}
      {!allowed && !availability.isFetching && (
        <p role="status">
          Payment continuation is unavailable. Refresh the receipt to check the current funding and
          receiving status.
        </p>
      )}
      {allowed && (
        <>
          {awaiting && receipt.paymentProvider === 'paypal' && <h3>1. Approve on PayPal</h3>}
          <label className="contribution-consent">
            <input
              type="checkbox"
              checked={reviewed}
              disabled={busy}
              onChange={(event) => setReviewed(event.target.checked)}
            />
            <span>
              {retryPreparation
                ? 'I reviewed the amount, recorded fee and terms and want to retry the same PayPal preparation.'
                : 'I reviewed this checkout’s amount, recorded fee and accepted terms and want to continue to ' +
                  (receipt.paymentProvider === 'stripe' ? 'Stripe.' : 'PayPal.')}
            </span>
          </label>
          <Button
            aria-busy={resume.isPending}
            disabled={!reviewed || busy}
            onClick={() => {
              if (!busy) {
                capture.reset();
                setProblem(null);
                resume.mutate();
              }
            }}
          >
            {retryPreparation
              ? 'Retry PayPal preparation'
              : 'Continue to ' + (receipt.paymentProvider === 'stripe' ? 'Stripe' : 'PayPal')}
          </Button>
          {awaiting && receipt.paymentProvider === 'paypal' && (
            <>
              <h3>2. Finish after PayPal approval</h3>
              <p>
                Use Continue to PayPal above first. After approving this order there, return here
                and confirm below to finish payment. Returning here alone does not complete payment.
              </p>
              <label className="contribution-consent">
                <input
                  type="checkbox"
                  checked={captureConfirmed}
                  disabled={busy || !!captureAttempt}
                  onChange={(event) => setCaptureConfirmed(event.target.checked)}
                />
                <span>
                  I approved this order on PayPal and confirm completion of the reviewed
                  contribution.
                </span>
              </label>
              <Button
                aria-busy={capture.isPending}
                disabled={
                  !captureConfirmed || (!!captureAttempt && !uncertain && !capture.isPending)
                }
                onClick={() => {
                  if (busy) return;
                  try {
                    resume.reset();
                    setProblem(null);
                    const attempt = captureAttempt ?? runtime.payments.prepareCapture(receipt);
                    setCaptureAttempt(attempt);
                    capture.mutate(attempt);
                  } catch (error) {
                    setProblem(error);
                  }
                }}
              >
                {captureAttempt ? 'Retry same PayPal completion' : 'Complete PayPal payment'}
              </Button>
            </>
          )}
        </>
      )}
      {retryPreparation && resume.isSuccess && !resume.data.available && (
        <p role="status">
          PayPal preparation is still unconfirmed. Check this receipt before trying again.
        </p>
      )}
      {!!error && <p role="alert">{checkoutMessage(error)}</p>}
      {capture.isSuccess && (
        <p role="status">
          {capture.data.paymentStatus === 'confirmed'
            ? 'PayPal payment is confirmed. Refresh the receipt to see its current details.'
            : 'Payment is not confirmed. If you have not approved the order yet, use Continue to PayPal above. Otherwise refresh this receipt to check again.'}
        </p>
      )}
      {uncertain && (
        <p>
          {captureAttempt
            ? 'Refresh the canonical receipt or deliberately retry the same held completion request. Do not start another payment to resolve an unknown result.'
            : 'Refresh the canonical receipt, then retry continuing this same checkout. Continuing does not create a replacement checkout.'}
        </p>
      )}
    </section>
  );
}
