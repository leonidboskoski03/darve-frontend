import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import { moneyDisplay } from '@/design-system/money-display';
import { Skeleton, SkeletonGroup } from '@/design-system/skeleton';
import { Tooltip } from '@/design-system/tooltip';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createReportingClient, defaultReportingZone } from '@/services/reporting/index';
import './payout-earnings.css';

function Term({ children, tip }: { children: string; tip: string }) {
  return (
    <span className="payout-earnings__term">
      {children}
      <Tooltip label={tip}>
        <button type="button" className="payout-earnings__info" aria-label={`About ${children}`}>
          <Info size={13} aria-hidden="true" />
        </button>
      </Tooltip>
    </span>
  );
}

const sum = (...values: (string | null)[]) =>
  values.reduce((total, value) => total + (value ? BigInt(value) : 0n), 0n).toString();

/** All-time contributions from the dashboard summary, one row per currency. */
export function PayoutEarnings({
  session,
  scope,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const input = useMemo(() => ({ timeZone: defaultReportingZone() }), []);
  const query = useQuery({
    queryKey: scope.key(['dashboard', 'payout-earnings', input]),
    queryFn: ({ signal }) => client.summary(input, signal),
    retry: false,
  });
  const rows = query.data?.data.history.contributionsByCurrency ?? [];
  const challenges = query.data?.data.history;

  return (
    <section className="payout-earnings" aria-labelledby="payout-earnings-title">
      <header className="payout-earnings__head">
        <h2 id="payout-earnings-title">Contributions so far</h2>
        {challenges ? (
          <p>
            {challenges.historicallyFundedChallenges} of {challenges.acceptedChallenges} accepted
            challenges reached their goal
          </p>
        ) : null}
      </header>
      {query.isPending ? (
        <SkeletonGroup label="Loading contributions" className="payout-earnings__grid">
          {[0, 1, 2].map((key) => (
            <span key={key} className="payout-earnings__tile">
              <Skeleton width="45%" />
              <Skeleton width="70%" height="1.8rem" />
            </span>
          ))}
        </SkeletonGroup>
      ) : query.isError ? (
        <p className="payout-earnings__empty">Contribution totals could not be loaded right now.</p>
      ) : rows.length === 0 ? (
        <p className="payout-earnings__empty">
          No contributions yet. Totals appear here after viewers fund a challenge.
        </p>
      ) : (
        rows.map((row) => (
          <dl key={row.currency} className="payout-earnings__grid">
            <div className="payout-earnings__tile payout-earnings__tile--lead">
              <dt>
                <Term tip="Everything viewers paid towards your challenges, before refunds.">
                  Received
                </Term>
              </dt>
              <dd>{moneyDisplay(row.grossContributions, row.currency)}</dd>
              <span className="payout-earnings__sub">
                {row.currency} · {row.paymentCount}{' '}
                {row.paymentCount === 1 ? 'payment' : 'payments'}
              </span>
            </div>
            <div className="payout-earnings__tile">
              <dt>
                <Term tip="Contributions Darve is still holding for your challenges.">
                  Held for challenges
                </Term>
              </dt>
              <dd>
                {row.remainingContributions === null
                  ? '—'
                  : moneyDisplay(row.remainingContributions, row.currency)}
              </dd>
            </div>
            <div className="payout-earnings__tile">
              <dt>
                <Term tip="Payments returned to viewers or reversed by their bank.">Refunded</Term>
              </dt>
              <dd>{moneyDisplay(sum(row.refundedGross, row.reversedGross), row.currency)}</dd>
            </div>
          </dl>
        ))
      )}
      {rows.some((row) => row.adjustmentReviewRequired || row.adjustmentInconsistent) ? (
        <p className="payout-earnings__note" role="status">
          Some amounts are being reviewed and may change.
        </p>
      ) : null}
    </section>
  );
}
