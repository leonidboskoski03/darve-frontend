import { CircleCheck, Coins, Flag, Target } from 'lucide-react';
import { InfoTip } from '@/design-system/info-tip';
import { moneyDisplay } from '@/design-system/money-display';
import { Skeleton } from '@/design-system/skeleton';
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
  if (query.isError) return null;
  const history = query.data?.data.history;
  const accepted = history?.acceptedChallenges ?? 0;
  const funded = history?.historicallyFundedChallenges ?? 0;
  const rate = accepted ? fundedPercent(String(funded), String(accepted)) : 0;
  const money = history?.contributionsByCurrency ?? [];
  const payments = money.reduce((total, row) => total + row.paymentCount, 0);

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
        <span className="history-summary__label">
          Earned
          <InfoTip
            topic="earned"
            label="Everything viewers paid towards your challenges, before refunds. Each currency is counted on its own."
          />
        </span>
        {history ? (
          money.length ? (
            <span className="history-summary__money">
              {money.map((row) => (
                <strong key={row.currency}>
                  {moneyDisplay(row.grossContributions, row.currency)}
                </strong>
              ))}
            </span>
          ) : (
            <strong>—</strong>
          )
        ) : (
          <Skeleton width="5rem" height="1.6rem" />
        )}
        <span className="history-summary__sub">
          {payments} {payments === 1 ? 'payment' : 'payments'}
        </span>
      </div>
    </section>
  );
}
