import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { Button } from '@/design-system/button';
import {
  contributionMessage,
  contributionMoney,
  validReceiptId,
  type ContributionRuntime,
} from '@/services/contributions/index';
import './contributions.css';
import { ReceiptActions } from './receipt-actions';

const time = (value: string | null) =>
  value === null
    ? 'Not supplied'
    : new Intl.DateTimeFormat('en', {
        timeZone: 'UTC',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(value)) + ' UTC';
export function ReceiptLookup({ onOpen }: { onOpen: (id: string) => void }) {
  const [id, setId] = useState(''),
    [invalid, setInvalid] = useState(false);
  return (
    <>
      <header className="contribution-heading">
        <p className="ds-eyebrow">Your contribution record</p>
        <h1>Find a private receipt</h1>
        <p className="contribution-muted">
          Use the checkout reference from your contribution and the same browser. The private
          browser cookie is required; a reference alone grants no access.
        </p>
      </header>
      <form
        className="contribution-lookup"
        onSubmit={(event) => {
          event.preventDefault();
          if (!validReceiptId(id.trim())) {
            setInvalid(true);
            return;
          }
          setInvalid(false);
          onOpen(id.trim());
        }}
      >
        <label className="ds-field">
          <span className="ds-field__label">Checkout reference</span>
          <input
            className="ds-input"
            value={id}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'receipt-reference-error' : undefined}
            onChange={(event) => {
              setId(event.target.value);
              setInvalid(false);
            }}
            required
          />
        </label>
        {invalid && (
          <p id="receipt-reference-error" role="alert">
            Enter a valid checkout reference.
          </p>
        )}
        <Button type="submit">Open private receipt</Button>
      </form>
      <p className="contribution-muted">
        Darve cannot restore a missing private cookie from this reference. No sign-in or payment is
        performed here.
      </p>
    </>
  );
}
export function PrivateReceipt({
  runtime,
  id,
  visible,
  revision,
}: {
  runtime: ContributionRuntime;
  id: string;
  visible: boolean;
  revision: number;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const query = useQuery({
    queryKey: runtime.scope.key(['receipt', id, revision]),
    queryFn: ({ signal }) => runtime.receipt(id, signal),
    enabled: visible,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) => {
      if (!visible || state.error || !state.data || state.dataUpdateCount > 24) return false;
      const receipt = state.data;
      return receipt.paymentStatus !== 'failed' &&
        (receipt.paymentStatus !== 'confirmed' ||
          receipt.verifiedPayments.some((payment) => payment.eligibility === 'unclassified'))
        ? 5_000
        : false;
    },
  });
  const receipt = visible && !query.isError ? query.data : undefined;
  const publicId = receipt?.publicChallengeId;
  const challenge = useQuery(
    {
      queryKey: ['public-challenge', publicId],
      enabled: !!publicId,
      queryFn: ({ signal }) => runtime.challenge(publicId!, signal),
      retry: false,
    },
    runtime.publicQueries,
  ).data?.data;
  const fundedLabel = contributionMoney(
    receipt?.amount.amountMinor ?? '0',
    receipt?.amount.currency ?? 'EUR',
  );
  const challengeTitle =
    challenge?.contentAvailability === 'available' ? challenge.terms.text : null;

  return (
    <>
      <div className="contribution-panel contribution-panel--receipt">
        <header className="contribution-heading">
          <p className="ds-eyebrow">Private receipt</p>
          <h1 ref={heading} tabIndex={-1}>
            {receipt?.paymentStatus === 'confirmed'
              ? 'Contribution received'
              : receipt?.paymentStatus === 'failed'
                ? 'Checkout didn’t complete'
                : 'Your contribution'}
          </h1>
        </header>
        {query.isError && visible && (
          <Button
            tone="secondary"
            aria-busy={visible && query.isFetching}
            disabled={!visible}
            onClick={() => {
              if (!query.isFetching) runtime.refreshPrivate();
            }}
          >
            Refresh receipt
          </Button>
        )}
        {!visible ? (
          <p className="contribution-muted" role="status">
            Private receipt hidden while this page is inactive.
          </p>
        ) : query.isFetching && !receipt ? (
          <p className="contribution-muted" role="status">
            Checking private receipt…
          </p>
        ) : null}
        {query.error && visible && <p role="alert">{contributionMessage(query.error)}</p>}
        {receipt && (
          <section
            className={
              'contribution-card contribution-receipt' +
              (receipt.paymentStatus === 'confirmed'
                ? ' contribution-receipt--success'
                : receipt.paymentStatus === 'failed'
                  ? ' contribution-receipt--failed'
                  : ' contribution-receipt--pending')
            }
            aria-labelledby="receipt-state-heading"
          >
            {receipt.paymentStatus === 'confirmed' ? (
              <span className="contribution-receipt__mark" aria-hidden="true">
                <CheckCircle2 size={28} />
              </span>
            ) : null}
            <p className="ds-eyebrow">
              {receipt.paymentProvider === 'stripe' ? 'Stripe' : 'PayPal'} ·{' '}
              {receipt.paymentStatus === 'confirmed'
                ? 'Confirmed'
                : receipt.paymentStatus === 'failed'
                  ? 'Failed'
                  : 'Pending'}
            </p>
            <h2 id="receipt-state-heading">
              {receipt.paymentStatus === 'confirmed'
                ? 'You funded ' + fundedLabel
                : receipt.paymentStatus === 'failed'
                  ? 'Checkout failed'
                  : 'Confirming your payment…'}
            </h2>
            {receipt.paymentStatus === 'confirmed' ? (
              <p className="contribution-receipt__thanks">
                {challengeTitle
                  ? `Toward: ${challengeTitle}`
                  : 'Thank you — your support is on the challenge.'}
              </p>
            ) : receipt.paymentStatus === 'failed' ? (
              <p className="contribution-muted">
                Nothing was charged for this attempt. You can return to the challenge and try again.
              </p>
            ) : (
              <p className="contribution-muted contribution-receipt__pulse" role="status">
                Waiting for the payment provider. This usually takes a few seconds.
              </p>
            )}
            <dl className="contribution-details">
              <div>
                <dt>Contribution</dt>
                <dd>{contributionMoney(receipt.amount.amountMinor, receipt.amount.currency)}</dd>
              </div>
              <div>
                <dt>Payment processing fee</dt>
                <dd>
                  {contributionMoney(receipt.darveFee.amountMinor, receipt.darveFee.currency)}
                </dd>
              </div>
              <div>
                <dt>{receipt.verifiedPayments[0]?.paidAt ? 'Paid' : 'Checkout started'}</dt>
                <dd>{time(receipt.verifiedPayments[0]?.paidAt ?? receipt.createdAt)}</dd>
              </div>
            </dl>
            <a
              className="contribution-receipt__link"
              href={'/contribute/' + receipt.publicChallengeId}
            >
              {challengeTitle ?? 'View the public challenge'}
            </a>
            {receipt.verifiedPayments.some((payment) => payment.eligibility === 'unclassified') && (
              <p className="contribution-muted">
                We’re checking whether this payment counts toward the goal.
              </p>
            )}
          </section>
        )}
        <ReceiptActions
          runtime={runtime}
          receipt={receipt}
          onAcknowledged={() => heading.current?.focus()}
        />
      </div>
      <p className="contribution-footnote">
        <a href="/receipts">Look up another receipt</a>
      </p>
    </>
  );
}
