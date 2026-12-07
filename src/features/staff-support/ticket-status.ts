/** Staff wording and badge tone for each ticket status. */
export const ticketStatus = {
  open: { label: 'Open', tone: 'neutral' },
  in_progress: { label: 'In progress', tone: 'brand' },
  waiting_for_streamer: { label: 'Waiting for creator', tone: 'warning' },
  resolved: { label: 'Resolved', tone: 'success' },
} as const;
