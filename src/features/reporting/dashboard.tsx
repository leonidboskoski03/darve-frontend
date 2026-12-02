import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  createReportingClient,
  reportingQuery,
  ReportingError,
  reportTime,
  type DashboardQuery,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import './reporting.css';

const activityLabels = {
  challenge_accepted: 'Challenge accepted',
  goal_recognized: 'Goal recognized',
  streamer_declared: 'Streamer declared completion',
  provider_success_reference: 'Verified contribution reference',
};

export function Dashboard({
  session,
  snapshot,
  input,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  input: DashboardQuery;
  /** Kept for route compatibility; reporting filters are off the main dashboard. */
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
          Loading recent activity…
        </p>
      )}
      {value ? (
        <section className="dash-activity-block" aria-labelledby="dash-activity-title">
          <h2 id="dash-activity-title">Recent activity</h2>
          {value.recentActivity.items.length === 0 ? (
            <p className="dash-tool__status">No recent activity yet.</p>
          ) : (
            <ol className="dash-activity">
              {value.recentActivity.items.map((item, index) => (
                <li key={`${item.kind}:${item.id}:${index}`}>
                  <a href={'/challenges/' + item.challengeId + '?from=dashboard&view=past'}>
                    {activityLabels[item.kind]}
                  </a>
                  <time dateTime={item.occurredAt}>{reportTime(item.occurredAt)}</time>
                </li>
              ))}
            </ol>
          )}
        </section>
      ) : null}
    </>
  );
}
