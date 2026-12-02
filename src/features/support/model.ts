import { creatorTime } from '@/shared/creator-time';
import { SupportError, type SupportTicket } from '@/services/support/index';
export const categoryLabels = {
  account: 'Account help',
  challenge: 'Challenge help',
  stream: 'Stream help',
  other: 'Something else',
} as const;

/** Unique topic choices for the compose dropdown — keep labels distinct. */
export const categoryOptions = [
  'account',
  'challenge',
  'stream',
  'other',
] as const satisfies ReadonlyArray<keyof typeof categoryLabels>;

/** UI categories; `other` needs a backend contract field — maps to account until then. */
export type SupportCategoryChoice = (typeof categoryOptions)[number];
export const toSupportCategory = (category: SupportCategoryChoice) =>
  category === 'other' ? ('account' as const) : category;
export const statusLabels = {
  open: 'Open',
  in_progress: 'In progress',
  waiting_for_streamer: 'Waiting for you',
  resolved: 'Resolved',
};
export const date = (value: string) => creatorTime(value);
export const ticketLabel = (ticket: SupportTicket) => categoryLabels[ticket.category];
export function errorCopy(error: unknown) {
  if (!(error instanceof SupportError)) return 'Support is unavailable. Try refreshing this view.';
  if (error.problem.status === 401 || error.problem.category === 'authority')
    return 'Darve could not authorize this support action.';
  if (error.problem.status === 403 || error.problem.status === 404)
    return 'This support conversation is unavailable to your account.';
  if (error.problem.status === 409)
    return 'The conversation changed or its page expired. Refresh and review the current information.';
  if (error.problem.status === 429)
    return 'Support requests are temporarily limited. Wait before trying again.';
  if (error.problem.status === 400 || error.problem.category === 'configuration')
    return 'Check your message and context. The server may apply a shorter message limit or reject an unavailable resource.';
  return 'Support is unavailable. No change has been confirmed.';
}
