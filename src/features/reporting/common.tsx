import { reportingMessage, moneyText, reportTime } from '@/services/reporting/index';
import type { DashboardMoneyDto, DashboardTotalsDto } from '@/services/contracts/index';

export function ReportProblem({ error }: { error: unknown }) {
  return error ? (
    <p role="alert" className="report-warning">
      {reportingMessage(error)}
    </p>
  ) : null;
}
export function AsOf({ time }: { time: string }) {
  return (
    <p className="report-muted">
      Snapshot as of <time dateTime={time}>{reportTime(time)}</time>. Refresh for current status.
    </p>
  );
}
const totalLabels = {
  technical: {
    accepted: 'Accepted challenges',
    funded: 'Historically funded challenges',
    completed: 'Streamer-declared completions',
  },
  plain: {
    accepted: 'Challenges you took',
    funded: 'Challenges that got funded',
    completed: 'Challenges you marked done',
  },
} as const;

export function Totals({
  value,
  plain = false,
}: {
  value: DashboardTotalsDto;
  /** My Account wording — short and non-accounting. */
  plain?: boolean;
}) {
  const labels = plain ? totalLabels.plain : totalLabels.technical;
  return (
    <dl className="report-stats">
      <div>
        <dt>{labels.accepted}</dt>
        <dd>{value.acceptedChallenges.toLocaleString('en')}</dd>
      </div>
      <div>
        <dt>{labels.funded}</dt>
        <dd>{value.historicallyFundedChallenges.toLocaleString('en')}</dd>
      </div>
      <div>
        <dt>{labels.completed}</dt>
        <dd>{value.streamerDeclaredCompletions.toLocaleString('en')}</dd>
      </div>
    </dl>
  );
}

const moneyLabels = {
  technical: {
    grossContributions: 'Gross contributions',
    deadlineEligibleGross: 'Deadline-eligible gross',
    lateGross: 'Late gross',
    timingUnclassifiedGross: 'Timing unclassified',
    refundedGross: 'Refunded gross',
    reversedGross: 'Reversed gross',
    adjustedGross: 'Adjusted gross',
    remainingContributions: 'Held for this challenge',
  },
  plain: {
    grossContributions: 'Total tipped',
    deadlineEligibleGross: 'On-time tips',
    lateGross: 'Late tips',
    timingUnclassifiedGross: 'Tips still checking timing',
    refundedGross: 'Refunded',
    reversedGross: 'Reversed',
    adjustedGross: 'Adjustments',
    remainingContributions: 'Held for this challenge',
  },
} as const;

const moneyKeys = [
  'grossContributions',
  'deadlineEligibleGross',
  'lateGross',
  'timingUnclassifiedGross',
  'refundedGross',
  'reversedGross',
  'adjustedGross',
  'remainingContributions',
] as const;

function MoneyFields({
  row,
  keys,
  labels,
}: {
  row: DashboardMoneyDto;
  keys: readonly (typeof moneyKeys)[number][];
  labels: (typeof moneyLabels)[keyof typeof moneyLabels];
}) {
  return (
    <dl>
      {keys.map((key) => (
        <div key={key}>
          <dt>{labels[key]}</dt>
          <dd>{moneyText(row[key], row.currency)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function CurrencyRows({
  rows,
  hideUnavailable = false,
  plain = false,
}: {
  rows: DashboardMoneyDto[];
  /** Account analytics: skip null money rows and drop Held for this challenge. */
  hideUnavailable?: boolean;
  /** My Account wording — short and non-accounting. */
  plain?: boolean;
}) {
  const labels = plain ? moneyLabels.plain : moneyLabels.technical;
  const visible = hideUnavailable
    ? moneyKeys.filter((key) => key !== 'remainingContributions')
    : [...moneyKeys];
  return rows.length === 0 ? (
    <p className="report-muted">
      {plain ? 'No tip totals yet.' : 'No verified contribution rows in this scope.'}
    </p>
  ) : (
    <div className="report-money">
      {rows.map((row) => {
        const keys = visible.filter((key) => !hideUnavailable || row[key] !== null);
        const summaryKeys = keys.filter((key) => key === 'grossContributions');
        const detailKeys = keys.filter((key) => key !== 'grossContributions');
        return (
          <article className="report-currency" key={row.currency}>
            <h3>{row.currency}</h3>
            <p>
              {plain
                ? `${row.paymentCount.toLocaleString('en')} tip${row.paymentCount === 1 ? '' : 's'} received`
                : `${row.paymentCount} verified payments`}
            </p>
            {plain ? (
              <>
                <MoneyFields row={row} keys={summaryKeys} labels={labels} />
                {detailKeys.length > 0 ? (
                  <details className="report-currency__details">
                    <summary>Details</summary>
                    <MoneyFields row={row} keys={detailKeys} labels={labels} />
                  </details>
                ) : null}
              </>
            ) : (
              <MoneyFields row={row} keys={keys} labels={labels} />
            )}
            {row.adjustmentReviewRequired && (
              <p role="status">
                {plain ? 'Some tip amounts still need a review.' : 'Adjustment review is required.'}
              </p>
            )}
            {row.adjustmentInconsistent && (
              <p role="status">
                {plain
                  ? 'Some tip amounts look inconsistent and need a check.'
                  : 'Adjustment information is inconsistent.'}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
