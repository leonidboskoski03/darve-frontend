import type { StaffTicket } from '@/services/staff-support/index';

export function assignmentLabel(
  ticket: Pick<StaffTicket, 'assigneeId' | 'assigneeName' | 'assigneeRole'>,
) {
  if (!ticket.assigneeId) return 'Unassigned';
  const role =
    ticket.assigneeRole === 'OWNER_ADMIN'
      ? 'Owner'
      : ticket.assigneeRole === 'SUPPORT'
        ? 'Support'
        : null;
  return ticket.assigneeName
    ? ticket.assigneeName + (role ? ' (' + role + ')' : '')
    : (role ?? 'Staff member');
}
