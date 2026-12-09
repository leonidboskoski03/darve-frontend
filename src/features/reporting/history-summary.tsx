import { CircleCheck, Coins, Flag, Target } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { moneyDisplay } from '@/design-system/money-display';
import { Skeleton } from '@/design-system/skeleton';
import { euroMinorToDollarMinor, fetchEuroToDollar } from '@/services/exchange-rates/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useAllTimeSummary } from './all-time-summary';
import { fundedPercent } from './dashboard-model';

/** All-time totals above the History list, from the owner's dashboard summary. */
export function HistorySummary({
  session,
  scope,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
}) {
  const query = useAllTimeSummary(session, scope);
  const history = query.data?.data.history;
  const accepted = history?.acceptedChallenges ?? 0;
  const funded = history?.historicallyFundedChallenges ?? 0;
  const rate = accepted ? fundedPercent(String(funded), String(accepted)) : 0;
  const money = history?.contributionsByCurrency ?? [];
  const payments = money.reduce((total, row) => total + row.paymentCount, 0);
  const euroRow = money.find((row) => row.currency === 'EUR');
  const fx = useQuery({
    queryKey: ['exchange-rates', 'EUR-USD'],
    queryFn: ({ signal }) => fetchEuroToDollar(signal),
    enabled: Boolean(euroRow && euroRow.grossContributions !== '0'),
    staleTime: 6 * 60 * 60_000,
    retry: false,
  });
  // Everything shown in dollars; euros are converted at the latest ECB reference rate.
  const dollarMinor = money.reduce<number | null>((total, row) => {
    if (total === null) return null;
    if (row.currency === 'USD') return total + Number(row.grossContributions);
    if (row.currency === 'EUR')
      return row.grossContributions === '0'
        ? total
        : fx.data
          ? total + euroMinorToDollarMinor(row.grossContributions, fx.data.rate)
          : null;
    return null;
  }, 0);
  const dollars =
    money.length && dollarMinor !== null ? moneyDisplay(String(dollarMinor), 'USD') : null;
  const euros =
    euroRow && euroRow.grossContributions !== '0'
      ? moneyDisplay(euroRow.grossContributions, 'EUR')
      : null;

  if (query.isError) return null;
  return (
    <section className="history-summary" aria-label="All-time totals" aria-busy={!history}>
      <div className="history-summary__tile">
        <span className="history-summary__icon" aria-hidden="true">
          <Flag size={18} />
        </span>
        <span className="history-summary__label">Accepted</span>
        <strong>{history ? accepted : <Skeleton width="2.5rem" height="1.6rem" />}</strong>
        <span className="history-summary__sub">challenges picked from chat</span>
      </div>
      <div className="history-summary__tile">
        <span className="history-summary__icon" aria-hidden="true">
          <Target size={18} />
        </span>
        <span className="history-summary__label">Reached goal</span>
        <strong>
          {history ? (
            <>
              {funded}
              <small> / {accepted}</small>
            </>
          ) : (
            <Skeleton width="3.5rem" height="1.6rem" />
          )}
        </strong>
        <span
          className="history-summary__bar"
          role="progressbar"
          aria-label="Challenges that reached their goal"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={rate}
        >
          <span style={{ width: `${rate}%` }} />
        </span>
      </div>
      <div className="history-summary__tile">
        <span className="history-summary__icon history-summary__icon--done" aria-hidden="true">
          <CircleCheck size={18} />
        </span>
        <span className="history-summary__label">Completed</span>
        <strong>
          {history ? (
            history.streamerDeclaredCompletions
          ) : (
            <Skeleton width="2.5rem" height="1.6rem" />
          )}
        </strong>
        <span className="history-summary__sub">marked done on stream</span>
      </div>
      <div className="history-summary__tile history-summary__tile--lead">
        <span className="history-summary__icon" aria-hidden="true">
          <Coins size={18} />
        </span>
        <span className="history-summary__label">Earned</span>
        {history ? (
          <strong>{dollars ?? (money.length ? null : '—')}</strong>
        ) : (
          <Skeleton width="5rem" height="1.6rem" />
        )}
        {history && !dollars && money.length ? (
          <span className="history-summary__money">
            {money.map((row) => (
              <strong key={row.currency}>
                {moneyDisplay(row.grossContributions, row.currency)}
              </strong>
            ))}
          </span>
        ) : null}
        <span className="history-summary__sub">
          {payments} {payments === 1 ? 'payment' : 'payments'}
          {dollars && euros ? ` · ${euros} converted at the ECB rate` : ''}
        </span>
      </div>
    </section>
  );
}
