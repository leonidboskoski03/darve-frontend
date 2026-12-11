import { Badge } from '@/design-system/badge';
import { IconButton } from '@/design-system/icon-button';
import { PageIntro } from '@/design-system/page-intro';
import { Pager } from '@/design-system/pager';
import { TitleRow } from '@/design-system/info-tip';
import { ActionLink } from '@/design-system/action-link';
import { subscribeSupportList } from '@/services/support-live-list/index';
import {
  isSupportSoundMuted,
  playSupportSound,
  setSupportSoundMuted,
} from '@/services/support-sound/index';
import { SupportSoundToggle } from '@/design-system/support-sound';
import { useEffect, useEffectEvent, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Plus, ChevronRight, MessageSquare, RefreshCw, ArrowRight, LifeBuoy } from 'lucide-react';
import { Button } from '@/design-system/button';
import type {
  SupportClient,
  SupportContext,
  SupportListFilter,
  SupportTicket,
} from '@/services/support/index';
import { SupportError } from '@/services/support/index';
import {
  categoryHints,
  categoryIcons,
  categoryLabels,
  categoryOrder,
  statusLabels,
  statusShort,
  statusTones,
  ticketLabel,
  ticketReference,
  date,
} from './model';
import { SupportFailure } from './common';
import { NewTicket } from './compose';

/** Conversations shown per screen; the server is asked for the same page size. */
export const SUPPORT_PAGE_SIZE = 5;
const statusOrder = ['waiting_for_streamer', 'open', 'in_progress', 'resolved'] as const;
const statusGuide = statusOrder.map((s) => `${statusLabels[s]}: ${statusShort[s]}`).join(' ');

const quickFixes = [
  {
    title: 'An account won’t connect',
    body: 'Check each streaming account and sign in again if Darve asks.',
    href: '/account/connections',
    action: 'Open Connections',
  },
  {
    title: 'Viewer ideas don’t show up',
    body: 'Darve needs permission to read your chat. Connections shows it per account.',
    href: '/account/connections',
    action: 'Check chat reading',
  },
  {
    title: 'The overlay isn’t visible in OBS',
    body: 'Copy the Browser Source link again and check where the overlay sits.',
    href: '/obs',
    action: 'Open Overlay',
  },
  {
    title: 'A payout or payment account',
    body: 'See which payment account is linked and whether it can receive money.',
    href: '/account/payments',
    action: 'Open Payouts',
  },
];

type Filter = SupportListFilter | 'all';

export function TicketList({
  client,
  onOpen,
  initialContext,
  page,
  onPage,
  filter,
  onFilter,
}: {
  client: SupportClient;
  onOpen: (id: string) => void;
  initialContext?: SupportContext | undefined;
  /** Zero-based page, kept in the URL by the route. */
  page: number;
  onPage: (next: number) => void;
  filter: Filter;
  onFilter: (next: Filter) => void;
}) {
  const [creating, setCreating] = useState<SupportTicket['category'] | null>(
    initialContext ? (initialContext.kind === 'challenge' ? 'challenge' : 'stream') : null,
  );
  const [epoch, setEpoch] = useState(0);
  const status = filter === 'all' ? undefined : filter;
  const query = useInfiniteQuery({
    queryKey: client.scope.key(['support', 'tickets', epoch, filter]),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      client.tickets(pageParam, signal, SUPPORT_PAGE_SIZE, status),
    getNextPageParam: (last) => last.nextCursor,
    gcTime: 0,
  });
  const summary = useQuery({
    queryKey: client.scope.key(['support', 'summary', epoch]),
    queryFn: ({ signal }) => client.summary(signal),
    gcTime: 0,
  });
  const refresh = () => {
    for (const key of ['tickets', 'summary']) {
      void client.scope.queryClient.cancelQueries({ queryKey: client.scope.key(['support', key]) });
      client.scope.queryClient.removeQueries({ queryKey: client.scope.key(['support', key]) });
    }
    onPage(0);
    setEpoch((value) => value + 1);
  };
  const denied =
    query.error instanceof SupportError &&
    [401, 403, 404].includes(query.error.problem.status ?? 0);
  const updateList = useEffectEvent(() => {
    void query.refetch();
    void summary.refetch();
  });
  useEffect(() => {
    if (denied) return;
    return subscribeSupportList({
      origin: client.session.origin,
      path: '/api/support/tickets/events',
      authority: client.scope.signal,
      onRefresh: () => updateList(),
      onIncoming: playSupportSound,
      onDenied: (code) => {
        if (code === 401) void client.session.recheck();
        updateList();
      },
    });
  }, [client, denied]);

  const pages = query.data?.pages ?? [];
  // One more page while the server says more conversations exist; opening it loads them.
  const pageCount = Math.max(1, pages.length) + (query.hasNextPage ? 1 : 0);
  const current = Math.min(Math.max(0, page), pageCount - 1);
  const tickets = pages[current]?.items ?? [];
  const waitingForMore = current >= pages.length && query.hasNextPage;
  const { fetchNextPage, isFetchingNextPage, isError } = query;
  useEffect(() => {
    if (waitingForMore && !isFetchingNextPage && !isError) void fetchNextPage();
  }, [waitingForMore, isFetchingNextPage, isError, fetchNextPage]);

  if (creating && !denied)
    return (
      <NewTicket
        client={client}
        initialContext={initialContext}
        initialCategory={creating}
        onCreated={onOpen}
        onCancel={() => setCreating(null)}
      />
    );

  const counts = summary.data;
  const filters: { value: Filter; label: string; count?: number | undefined }[] = [
    { value: 'all', label: 'All' },
    { value: 'needs_reply', label: 'Needs your reply', count: counts?.needsReply },
    { value: 'active', label: 'Open', count: counts?.active },
    { value: 'resolved', label: 'Resolved', count: counts?.resolved },
  ];
  return (
    <div className="support-page">
      <PageIntro
        level={1}
        title="Help and support"
        info={{
          topic: 'support',
          label:
            'Private conversations between you and the Darve team. Only you and Darve support can read them.',
        }}
        actions={
          <div className="support-card__tools">
            <SupportSoundToggle
              compact
              readMuted={isSupportSoundMuted}
              saveMuted={setSupportSoundMuted}
            />
            <IconButton label="Refresh tickets" busy={query.isFetching} onClick={refresh}>
              <RefreshCw size={16} aria-hidden="true" />
            </IconButton>
          </div>
        }
      />
      <section className="support-banner" aria-labelledby="support-hero-heading">
        <span className="support-banner__icon">
          <LifeBuoy size={20} aria-hidden="true" />
        </span>
        <div className="support-banner__copy">
          <h2 id="support-hero-heading">How can we help?</h2>
          <p>
            {counts && counts.unreadTickets > 0 ? (
              <span className="support-banner__unread" role="status">
                <span className="support-ticket__dot" aria-hidden="true" />
                {counts.unreadTickets === 1
                  ? '1 conversation has a new reply.'
                  : `${counts.unreadTickets} conversations have new replies.`}
              </span>
            ) : (
              'Write to the Darve team. They reply here and Darve notifies you.'
            )}
          </p>
        </div>
        <Button disabled={denied} onClick={() => setCreating('account')}>
          <Plus size={18} aria-hidden="true" />
          New ticket
        </Button>
      </section>

      <section aria-labelledby="support-topics-heading" className="support-section">
        <h2 id="support-topics-heading">What do you need help with?</h2>
        <ul className="support-topic-grid">
          {categoryOrder.map((category) => {
            const Icon = categoryIcons[category];
            return (
              <li key={category}>
                <button
                  type="button"
                  className="support-topic-card"
                  disabled={denied}
                  onClick={() => setCreating(category)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span className="support-topic-card__copy">
                    <strong>{categoryLabels[category]}</strong>
                    <span>{categoryHints[category]}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="ticket-list-heading" className="support-section">
        <div className="support-section__head">
          <TitleRow topic="ticket status" info={statusGuide}>
            <h2 id="ticket-list-heading">Your conversations</h2>
          </TitleRow>
        </div>
        <div className="support-card support-inbox">
          <div className="support-filters" role="group" aria-label="Show conversations">
            {filters.map((item) => (
              <button
                key={item.value}
                type="button"
                className="support-filter"
                aria-pressed={filter === item.value}
                onClick={() => onFilter(item.value)}
              >
                {item.label}
                {item.count !== undefined ? (
                  <span className="support-filter__count">{item.count}</span>
                ) : null}
              </button>
            ))}
          </div>
          {query.isPending || waitingForMore ? (
            <p role="status" className="support-loading">
              Loading your conversations…
            </p>
          ) : query.isError && (!query.data || denied) ? (
            <SupportFailure error={query.error} retry={refresh} />
          ) : tickets.length ? (
            <ul className="support-ticket-list">
              {tickets.map((ticket) => {
                const Icon = categoryIcons[ticket.category];
                return (
                  <li key={ticket.id}>
                    <button
                      className="support-ticket"
                      data-status={ticket.status}
                      onClick={() => onOpen(ticket.id)}
                    >
                      <span className="support-ticket__icon">
                        <Icon size={18} aria-hidden="true" />
                      </span>
                      <span className="support-ticket__summary">
                        <span
                          className={
                            'support-ticket__title' +
                            (ticket.unread ? ' support-ticket__title--unread' : '')
                          }
                        >
                          {ticket.unread ? (
                            <span className="support-ticket__dot" role="img" aria-label="Unread" />
                          ) : null}
                          {ticketLabel(ticket)}
                        </span>
                        <span className="support-ticket__meta">
                          {ticketReference(ticket)} · Updated {date(ticket.updatedAt)}
                        </span>
                      </span>
                      <span className="support-ticket__state">
                        {ticket.unread ? (
                          <span className="support-ticket__new">
                            {ticket.unread === 1 ? '1 new reply' : `${ticket.unread} new replies`}
                          </span>
                        ) : null}
                        <Badge
                          tone={statusTones[ticket.status]}
                          dot={ticket.status === 'waiting_for_streamer'}
                        >
                          {statusLabels[ticket.status]}
                        </Badge>
                      </span>
                      <ChevronRight
                        className="support-ticket__arrow"
                        size={18}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="support-empty">
              <span className="support-empty__icon">
                <MessageSquare size={22} aria-hidden="true" />
              </span>
              <h3>
                {filter !== 'all'
                  ? 'Nothing here right now'
                  : current > 0
                    ? 'No conversations on this page'
                    : 'No conversations yet'}
              </h3>
              <p>
                {filter !== 'all'
                  ? 'No conversation matches this filter.'
                  : 'When something isn’t working, open a ticket. The conversation stays here.'}
              </p>
            </div>
          )}
          <Pager label="Conversation pages" page={current} pageCount={pageCount} onPage={onPage} />
        </div>
      </section>

      <section id="quick-fixes" aria-labelledby="quick-fixes-heading" className="support-section">
        <h2 id="quick-fixes-heading">Quick fixes</h2>
        <ul className="support-fix-grid">
          {quickFixes.map((fix) => (
            <li key={fix.title} className="support-card support-fix">
              <strong>{fix.title}</strong>
              <p>{fix.body}</p>
              <ActionLink tone="quiet" href={fix.href}>
                {fix.action}
                <ArrowRight size={16} aria-hidden="true" />
              </ActionLink>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
