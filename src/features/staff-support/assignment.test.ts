import { expect, it } from 'vitest';
import { assignmentLabel } from './assignment';

it('formats a staff name with its role and uses readable fallbacks', () => {
  const ticket = { assigneeId: 'identifier', assigneeRole: 'SUPPORT' as const };
  expect(assignmentLabel({ ...ticket, assigneeName: 'Ada Staff' })).toBe('Ada Staff (Support)');
  expect(assignmentLabel(ticket)).toBe('Support');
  expect(assignmentLabel({ assigneeId: null })).toBe('Unassigned');
});
