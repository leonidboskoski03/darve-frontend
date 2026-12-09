import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { createReportingClient, defaultReportingZone } from '@/services/reporting/index';

/** Before Darve existed, so the range covers every retained record. */
const FIRST_DAY = '2020-01-01';

/** Today's civil date (YYYY-MM-DD) in the given time zone. */
export function civilToday(timeZone: string, now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/**
 * The dashboard summary over all time. Without dates the server reports only the last 30 days,
 * so "so far" totals ask for the full range explicitly.
 */
export function useAllTimeSummary(session: CreatorSession, scope: CreatorSnapshot['scope']) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const input = useMemo(() => {
    const timeZone = defaultReportingZone();
    return { timeZone, fromDate: FIRST_DAY, throughDate: civilToday(timeZone) };
  }, []);
  return useQuery({
    queryKey: scope.key(['dashboard', 'all-time', input]),
    queryFn: ({ signal }) => client.summary(input, signal),
    retry: false,
  });
}
