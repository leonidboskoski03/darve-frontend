import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Brand } from '@/design-system/brand';
import { Button } from '@/design-system/button';
import { contributionMessage, type ContributionRuntime } from '@/services/contributions/index';
import './contributions.css';
import { ChallengeSummary } from './challenge-summary';
import { CheckoutFlow } from './checkout-flow';
import { AmountPicker } from './primary-amount';
import { usePrimaryQuotes } from './primary-quotes';
import { QuickPay } from './quick-pay';
import { StripeEmbedded } from './stripe-embedded';

type PayMethod = 'stripe' | 'paypal';

export function Contribution({
  runtime,
  publicId,
  onReceipt,
}: {
  runtime: ContributionRuntime;
  publicId: string;
  onReceipt: (id: string) => void;
}) {
  const [amount, setAmount] = useState({ text: '10', revision: 0 });
  const [guestName, setGuestName] = useState('');
  const [guestTouched, setGuestTouched] = useState(false);
  const [method, setMethod] = useState<PayMethod>('stripe');
  const query = useQuery(
    {
      queryKey: ['public-challenge', publicId],
      queryFn: ({ signal }) => runtime.challenge(publicId, signal),
      retry: false,
      refetchInterval: ({ state }) =>
        state.data?.data.funding.state === 'pending' && !state.error && state.dataUpdateCount <= 24
          ? 5_000
          : false,
    },
    runtime.publicQueries,
  );
  const read = !query.isError ? query.data : undefined;
  const value = read?.data;
  const quotes = usePrimaryQuotes(runtime, value, amount.text);
  const stripeReady = !!value?.availablePaymentProviders.some(
    ({ provider, availability }) => provider === 'stripe' && availability.available,
  );
  const paypalReady = !!value?.availablePaymentProviders.some(
    ({ provider, availability }) => provider === 'paypal' && availability.available,
  );
  const refresh = query.refetch;
  const closesAt = value?.fundingWindow?.effectiveClosesAt ?? value?.terms.fundingClosesAt;
  const serverTime = read?.serverTime;
  const pending = value?.funding.state === 'pending';
  useEffect(() => {
    if (!pending || !serverTime || !closesAt) return;
    const remaining = Date.parse(closesAt) - Date.parse(serverTime);
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => void refresh(), Math.min(remaining, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [pending, serverTime, closesAt, refresh]);
  const checkoutOpen = !!value?.checkoutAvailability.available;
  const activeMethod: PayMethod =
    method === 'stripe'
      ? stripeReady || !paypalReady
        ? 'stripe'
        : 'paypal'
      : paypalReady || !stripeReady
        ? 'paypal'
        : 'stripe';
  const showStripe = activeMethod === 'stripe';
  const showPaypal = activeMethod === 'paypal';
  const identityReady = guestName.trim().length > 0;
  const guestError = guestTouched && !identityReady ? 'Enter your username to continue.' : null;
  const amountError =
    amount.text.trim() === '' || Number(amount.text) <= 0
      ? 'Enter a valid amount greater than 0.'
      : null;

  return (
    <>
      <div className="contribution-panel">
        {read ? (
          <ChallengeSummary
            value={read.data}
            serverTime={read.serverTime}
            updatedAt={query.dataUpdatedAt}
          />
        ) : (
          <header className="contribution-heading">
            <h1>Support a challenge</h1>
            {query.isPending && <p role="status">Loading challenge…</p>}
            {query.error && <p role="alert">{contributionMessage(query.error, 'public')}</p>}
            {query.isError && (
              <Button tone="secondary" onClick={() => void refresh()}>
                Refresh challenge
              </Button>
            )}
          </header>
        )}
        {value && checkoutOpen && (
          <div className="contribution-compose">
            <AmountPicker
              amount={amount.text}
              currency={value.terms.goal.currency}
              error={amountError}
              onAmount={(text) =>
                setAmount((current) => ({ text, revision: current.revision + 1 }))
              }
            />
            <label className="contribution-guest-name ds-field">
              <span className="ds-field__label">Your username</span>
              <input
                className="ds-input"
                type="text"
                name="guest-display-name"
                autoComplete="nickname"
                placeholder="your_username"
                aria-required="true"
                aria-invalid={guestError ? true : undefined}
                aria-describedby={guestError ? 'guest-name-error' : undefined}
                value={guestName}
                onChange={(event) => setGuestName(event.target.value)}
                onBlur={() => setGuestTouched(true)}
              />
              {guestError ? (
                <span id="guest-name-error" className="ds-field__error" role="alert">
                  {guestError}
                </span>
              ) : (
                <span className="contribution-guest-name__hint">Required to continue</span>
              )}
            </label>
            {(stripeReady || paypalReady) && (
              <div
                className="ds-segment contribution-pay-segment"
                role="group"
                aria-label="Pay with"
              >
                {stripeReady && (
                  <button
                    type="button"
                    className="ds-segment__btn"
                    aria-pressed={activeMethod === 'stripe'}
                    onClick={() => setMethod('stripe')}
                  >
                    Stripe
                  </button>
                )}
                {paypalReady && (
                  <button
                    type="button"
                    className="ds-segment__btn"
                    aria-pressed={activeMethod === 'paypal'}
                    onClick={() => setMethod('paypal')}
                  >
                    PayPal
                  </button>
                )}
              </div>
            )}
            {showStripe && (
              <StripeEmbedded
                runtime={runtime}
                challenge={value}
                picked={amount}
                quoteQuery={quotes.stripe}
                identityReady={identityReady && !amountError}
              />
            )}
            {showPaypal && (
              <QuickPay
                runtime={runtime}
                challenge={value}
                picked={amount}
                quoteQuery={quotes.paypal}
                identityReady={identityReady && !amountError}
              />
            )}
            <p className="contribution-secure">
              <span className="contribution-secure__icon" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <rect
                    x="3.5"
                    y="7"
                    width="9"
                    height="6.5"
                    rx="1.2"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                  <path
                    d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"
                    stroke="currentColor"
                    strokeWidth="1.3"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              {showPaypal
                ? 'Secure payment via PayPal · No account needed'
                : 'Secure payment via Stripe · No account needed'}
            </p>
          </div>
        )}
        {!checkoutOpen && (
          <>
            <QuickPay
              runtime={runtime}
              challenge={value ?? null}
              picked={amount}
              quoteQuery={quotes.paypal}
            />
            <StripeEmbedded
              runtime={runtime}
              challenge={value ?? null}
              picked={amount}
              quoteQuery={quotes.stripe}
            />
            <CheckoutFlow runtime={runtime} current={value ?? null} onReceipt={onReceipt} />
          </>
        )}
      </div>
      <footer className="contribution-footer">
        <p className="contribution-footer__powered">
          Powered by <Brand filled />
        </p>
        <nav className="contribution-footer__links" aria-label="Legal">
          <a href="/legal/terms">Terms of Service</a>
          <a href="/privacy">Privacy</a>
          <a href="/safety">Safety Guidelines</a>
        </nav>
      </footer>
    </>
  );
}
