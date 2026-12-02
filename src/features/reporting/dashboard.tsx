import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  createReportingClient,
  reportingQuery,
  ReportingError,
  type DashboardQuery,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { Totals, CurrencyRows, ReportProblem } from './common';
import { totalTippedInEur } from './tip-total';
import './reporting.css';

export function Dashboard({
  session,
  snapshot,
  input,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  input: DashboardQuery;
  /** Kept for route compatibility; reporting filters stay off My Account. */
  onApply?: (value: DashboardQuery) => void;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const validation = useMemo(() => {
    try {
      return reportingQuery(input);
    } catch (error) {
      return error as ReportingError;
    }
  }, [input]);
  const query = useQuery({
    queryKey: snapshot.scope.key(['dashboard', input]),
    enabled: !(validation instanceof ReportingError),
    queryFn: ({ signal }) => client.summary(input, signal),
    retry: false,
  });
  const value = !query.isError ? query.data?.data : undefined;

  return (
    <>
      <ReportProblem error={validation instanceof ReportingError ? validation : query.error} />
      {query.isPending && !(validation instanceof ReportingError) && (
        <p className="dash-tool__status" role="status">
          Loading analytics…
        </p>
      )}
      {value ? (
        <section
          className="report-panel report-panel--account"
          aria-labelledby="dash-history-title"
        >
          <h2 id="dash-history-title" className="report-panel__title--quiet">
            Analytics
          </h2>
          <div className="report-glance">
            <div className="report-earned">
              <p className="report-earned__label">Total earned</p>
              <p className="report-earned__value">
                {totalTippedInEur(value.history.contributionsByCurrency)}
              </p>
            </div>
            <Totals value={value.history} plain />
          </div>
          <p className="report-payouts-link">
            <a href="/account/payments">View payouts</a>
          </p>
          <h3 className="report-money__heading report-money__heading--quiet">By currency</h3>
          <CurrencyRows rows={value.history.contributionsByCurrency} hideUnavailable plain />
        </section>
      ) : null}
    </>
  );
}
