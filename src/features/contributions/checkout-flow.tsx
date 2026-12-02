import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { MenuSelect } from '@/design-system/menu-select';
import {
  CheckoutError,
  checkoutMessage,
  checkoutUncertain,
  type CheckoutAttempt,
  type ContributionRuntime,
  type PublicChallengeDto,
} from '@/services/contributions/index';
import { viewerAlert } from './viewer-alert';

export function CheckoutFlow({
  runtime,
  current,
  onReceipt,
}: {
  runtime: ContributionRuntime;
  current: PublicChallengeDto | null;
  onReceipt: (id: string) => void;
}) {
  const [amount, setAmount] = useState('10.00');
  const [provider, setProvider] = useState<'stripe' | 'paypal' | ''>('');
  const [confirmed, setConfirmed] = useState(false);
  const [held, setHeld] = useState<CheckoutAttempt | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<{ amount?: string; provider?: string }>({});
  const mutation = useMutation({
    mutationFn: (attempt: CheckoutAttempt) => runtime.payments.create(attempt),
    retry: false,
    onSuccess: (receipt) => {
      runtime.refreshPrivate();
      onReceipt(receipt.id);
    },
  });
  const error = mutation.error ?? problem,
    uncertain = checkoutUncertain(error);
  const proof = error instanceof CheckoutError && error.problem.code === 'GUEST_PROOF_REQUIRED';
  const retry =
    !!held &&
    (uncertain ||
      proof ||
      (error instanceof CheckoutError && error.problem.code === 'RECEIVING_UNAVAILABLE'));
  const methods = held
    ? [held.context.provider]
    : (current?.availablePaymentProviders
        .filter((row) => row.availability.available)
        .map((row) => row.provider) ?? []);
  if (!held && (!current || !current.checkoutAvailability.available)) return null;
  return (
    <section
      className="contribution-checkout contribution-checkout--alt"
      aria-labelledby="prepare-checkout-heading"
    >
      <h2 id="prepare-checkout-heading" className="contribution-checkout__title">
        Redirect checkout
      </h2>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (mutation.isPending) return;
          try {
            setProblem(null);
            if (!confirmed) return;
            let attempt = held;
            if (!attempt) {
              const nextErrors: { amount?: string; provider?: string } = {};
              const parsed = Number(amount);
              if (amount.trim() === '' || !Number.isFinite(parsed) || parsed <= 0) {
                nextErrors.amount = 'Enter a valid amount greater than 0.';
              }
              if (!provider) nextErrors.provider = 'Choose a payment method.';
              setFieldErrors(nextErrors);
              if (nextErrors.amount || nextErrors.provider || !current || !provider) return;
              attempt = runtime.payments.prepare(current, provider, amount);
            }
            setFieldErrors({});
            setHeld(attempt);
            mutation.mutate(attempt);
          } catch (error) {
            setProblem(error);
          }
        }}
      >
        <fieldset disabled={!!held || mutation.isPending}>
          <legend>Contribution details</legend>
          <label className="ds-field">
            <span className="ds-field__label">
              Amount ({held?.context.currency ?? current?.terms.goal.currency})
            </span>
            <input
              className="ds-input"
              inputMode="decimal"
              value={amount}
              autoComplete="off"
              onChange={(event) => {
                setAmount(event.target.value);
                setFieldErrors((current) => {
                  const next = { ...current };
                  delete next.amount;
                  return next;
                });
              }}
              aria-required="true"
              aria-invalid={fieldErrors.amount ? true : undefined}
              aria-describedby={fieldErrors.amount ? 'checkout-amount-error' : undefined}
            />
            {fieldErrors.amount ? (
              <span id="checkout-amount-error" className="ds-field__error" role="alert">
                {fieldErrors.amount}
              </span>
            ) : null}
          </label>
          <label className="ds-field">
            <span className="ds-field__label" id="checkout-method-label">
              Payment method
            </span>
            <MenuSelect
              value={provider}
              aria-labelledby="checkout-method-label"
              placeholder="Choose a method"
              options={[
                { value: '', label: 'Choose a method', disabled: true },
                ...methods.map((method) => ({
                  value: method,
                  label: method === 'stripe' ? 'Stripe' : 'PayPal',
                })),
              ]}
              onChange={(next) => {
                setProvider(next as 'stripe' | 'paypal' | '');
                setFieldErrors((current) => {
                  const next = { ...current };
                  delete next.provider;
                  return next;
                });
              }}
            />
            {fieldErrors.provider ? (
              <span id="checkout-provider-error" className="ds-field__error" role="alert">
                {fieldErrors.provider}
              </span>
            ) : null}
          </label>
          {current?.fundingWindow && (
            <p className="contribution-viewer-text">{current.fundingWindow.disclosure}</p>
          )}
          <label className="contribution-consent">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              I reviewed this challenge, contribution amount and funding policy. I will review the
              recorded fee on my private receipt before continuing to the payment provider.
            </span>
          </label>
        </fieldset>
        {!!error && viewerAlert(checkoutMessage(error)) && (
          <p role="alert">{viewerAlert(checkoutMessage(error))}</p>
        )}
        {uncertain && (
          <p>
            Keep this page open to retain the original request. A deliberate retry uses the same
            method, amount, terms and request identity.
          </p>
        )}
        <Button
          type="submit"
          aria-busy={mutation.isPending}
          disabled={!confirmed || (!held && !current) || (!!held && !retry && !mutation.isPending)}
        >
          {held
            ? proof
              ? 'Continue same contribution'
              : 'Retry same preparation'
            : 'Prepare checkout'}
        </Button>
        {held && !retry && !mutation.isPending && (
          <Button
            tone="secondary"
            onClick={() => {
              setHeld(null);
              setConfirmed(false);
              mutation.reset();
              setProblem(null);
              void runtime.publicQueries.invalidateQueries({ queryKey: ['public-challenge'] });
            }}
          >
            Review contribution again
          </Button>
        )}
      </form>
      <p className="contribution-muted">
        Preparing checkout does not confirm a payment. The server checks exact amounts, terms,
        receiving availability and the funding window.
      </p>
    </section>
  );
}
