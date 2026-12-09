import { describe, expect, it } from 'vitest';
import { HISTORY_PAGE_SIZE, pastStatus, timeToGoal } from './history-model';

describe('history model', () => {
  it('shows seven challenges per page', () => {
    expect(HISTORY_PAGE_SIZE).toBe(7);
  });

  it('labels past challenges by performance first, then funding', () => {
    const status = (funding: 'pending' | 'funded' | 'unsuccessful', performance = 'awaiting') =>
      pastStatus({ funding: { state: funding }, performance: { state: performance } });
    expect(status('funded', 'declared_complete')).toEqual({ label: 'Completed', tone: 'complete' });
    expect(status('funded')).toEqual({ label: 'Funded', tone: 'funded' });
    expect(status('unsuccessful')).toEqual({ label: 'Not funded', tone: 'missed' });
    expect(status('pending').tone).toBe('pending');
  });

  it('describes how long the goal took', () => {
    const at = (minutes: number) => new Date(Date.UTC(2026, 11, 8, 18, minutes)).toISOString();
    expect(timeToGoal(at(50), at(54))).toBe('4 minutes');
    expect(timeToGoal(at(0), at(1))).toBe('1 minute');
    expect(timeToGoal(at(0), at(0))).toBe('Under a minute');
    expect(timeToGoal('2026-12-08T18:00:00Z', '2026-12-08T20:30:00Z')).toBe('2 h 30 min');
    expect(timeToGoal(at(10), at(5))).toBeNull();
  });
});
