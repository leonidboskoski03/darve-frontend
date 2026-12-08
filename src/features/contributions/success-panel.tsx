import { useEffect, useRef } from 'react';
import { CircleCheck } from 'lucide-react';
import { contributionMoney } from '@/services/contributions/index';

/**
 * Shown once the provider confirmed the payment. Takes focus and scrolls into view so a
 * viewer who paid in a popup or embedded form clearly sees that it went through.
 */
export function ContributionSuccess({
  amountMinor,
  currency,
  donorName,
  receiptHref,
}: {
  amountMinor: string | null;
  currency: string | undefined;
  donorName: string | undefined;
  receiptHref: string | null;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const target = heading.current;
    if (!target) return;
    target.scrollIntoView({ block: 'center' });
    target.focus({ preventScroll: true });
  }, []);
  const amount = amountMinor && currency ? contributionMoney(amountMinor, currency) : null;
  return (
    <div className="contribution-success" role="status">
      <CircleCheck className="contribution-success__icon" aria-hidden="true" />
      <p className="contribution-success__kicker">Thank you!</p>
      <h3 ref={heading} tabIndex={-1}>
        Payment confirmed
      </h3>
      <p>
        {amount ? `Your ${amount} contribution went through.` : 'Your contribution went through.'}{' '}
        The goal and the stream overlay update within a few seconds.
      </p>
      <p>
        {donorName ? (
          <>
            Shown on stream as <strong>{donorName}</strong>.
          </>
        ) : (
          'Your name is not shown on stream.'
        )}
      </p>
      {receiptHref && <a href={receiptHref}>View receipt</a>}
    </div>
  );
}
