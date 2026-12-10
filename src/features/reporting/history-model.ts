import { fundingLabel } from '@/services/reporting/index';

/** Past challenges shown per page. */
export const HISTORY_PAGE_SIZE = 5;

export function pastStatus(item: {
  funding: { state: 'pending' | 'funded' | 'unsuccessful' };
  performance: { state: string };
}) {
  if (item.performance.state === 'declared_complete')
    return { label: 'Completed', tone: 'complete' as const };
  if (item.funding.state === 'funded') return { label: 'Funded', tone: 'funded' as const };
  if (item.funding.state === 'unsuccessful')
    return { label: 'Not funded', tone: 'missed' as const };
  return { label: fundingLabel(item.funding.state), tone: 'pending' as const };
}

/** How long from accepting the challenge until its goal was reached. */
export function timeToGoal(acceptedAt: string, goalReachedAt: string): string | null {
  const start = Date.parse(acceptedAt);
  const end = Date.parse(goalReachedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const totalSec = Math.round((end - start) / 1000);
  if (totalSec < 60) return totalSec <= 1 ? 'Under a minute' : `${totalSec} seconds`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    if (secs === 0) return mins === 1 ? '1 minute' : `${mins} minutes`;
    return `${mins} min ${secs} sec`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return hours === 1 ? '1 hour' : `${hours} hours`;
  return `${hours} h ${remMins} min`;
}
