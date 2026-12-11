import { ticketCode } from '@/shared/ticket-code';
import { creatorTime } from '@/shared/creator-time';
import { SupportError, type SupportContext, type SupportTicket } from '@/services/support/index';
import type { BadgeTone } from '@/design-system/badge';
import {
  CircleHelp,
  CreditCard,
  Radio,
  Trophy,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export const categoryLabels: Record<SupportTicket['category'], string> = {
  account: 'Account',
  stream: 'Streaming',
  challenge: 'Challenges',
  payments: 'Payments',
  technical: 'Technical issues',
  other: 'Other',
};

export const categoryOrder: SupportTicket['category'][] = [
  'account',
  'stream',
  'challenge',
  'payments',
  'technical',
  'other',
];

export const categoryIcons: Record<SupportTicket['category'], LucideIcon> = {
  account: UserRound,
  stream: Radio,
  challenge: Trophy,
  payments: CreditCard,
  technical: Wrench,
  other: CircleHelp,
};

/** What each ticket topic covers, shown when a streamer picks one. */
export const categoryHints: Record<SupportTicket['category'], string> = {
  account: 'Signing in, profile and settings.',
  stream: 'Connections, chat and the overlay.',
  challenge: 'Ideas, accepted challenges and deadlines.',
  payments: 'Contributions, payment accounts and payouts.',
  technical: 'Errors, bugs and pages that don’t load.',
  other: 'Questions and feedback.',
};

/** Streamer-facing status words: who has the next move, not the staff workflow name. */
export const statusLabels: Record<SupportTicket['status'], string> = {
  open: 'Waiting for Darve',
  in_progress: 'In progress',
  waiting_for_streamer: 'Needs your reply',
  resolved: 'Resolved',
};

export const statusHints: Record<SupportTicket['status'], string> = {
  open: 'Darve has your message and will reply here.',
  in_progress: 'Darve is working on this. Replies appear here.',
  waiting_for_streamer: 'Darve needs more information from you. Reply below.',
  resolved: 'Darve marked this as solved. Reply if you still need help and it reopens.',
};

/** One short line per status for the list's status guide. */
export const statusShort: Record<SupportTicket['status'], string> = {
  waiting_for_streamer: 'Reply so Darve can continue.',
  open: 'Darve will reply here.',
  in_progress: 'Darve is on it.',
  resolved: 'Reply to reopen it.',
};

export const statusTones: Record<SupportTicket['status'], BadgeTone> = {
  open: 'neutral',
  in_progress: 'brand',
  waiting_for_streamer: 'warning',
  resolved: 'success',
};

export const contextKindLabels: Record<SupportContext['kind'], string> = {
  challenge: 'Challenge',
  round: 'Collection',
  broadcast: 'Stream',
};

export const date = (value: string) => creatorTime(value);
/** 'Dec 9, 2026' */
export const shortDate = (value: string) =>
  new Intl.DateTimeFormat('en', { year: 'numeric', month: 'short', day: 'numeric' }).format(
    new Date(value),
  );
/** 'December 9, 2026', used to separate days in a conversation. */
export const day = (value: string) =>
  new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', day: 'numeric' }).format(
    new Date(value),
  );
/** '7:10 PM' */
export const time = (value: string) =>
  new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
export const ticketReference = (ticket: SupportTicket) =>
  `${categoryLabels[ticket.category]} · ${ticketCode(ticket.id)}`;
export const ticketLabel = (ticket: SupportTicket) =>
  ticket.subject || categoryLabels[ticket.category];
export function errorCopy(error: unknown, contextAdd = false) {
  if (!(error instanceof SupportError)) return 'Support is unavailable. Try refreshing this view.';
  if (error.problem.status === 401 || error.problem.category === 'authority')
    return 'Darve could not authorize this support action.';
  if (error.problem.status === 403 || error.problem.status === 404)
    return 'This support conversation is unavailable to your account.';
  if (contextAdd && error.problem.code === 'CONFLICT')
    return 'This item is already linked to the conversation.';
  if (error.problem.code === 'STALE_VERSION')
    return 'The conversation changed or its page expired. Refresh and review the current information.';
  if (error.problem.status === 429)
    return 'Support requests are temporarily limited. Wait before trying again.';
  if (error.problem.status === 400 || error.problem.category === 'configuration')
    return 'Check your message and linked items. The server may apply a shorter message limit or reject an item that is no longer available.';
  return 'Support is unavailable. No change has been confirmed.';
}
