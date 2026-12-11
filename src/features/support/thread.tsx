import { ContentState } from '@/design-system/content-state';
import { useVisibleMessageRead } from '@/design-system/use-visible-message-read';
import { playSupportSound } from '@/services/support-sound/index';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Check,
  Copy,
  Headset,
  Info,
  Lock,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
} from 'lucide-react';
import { Badge } from '@/design-system/badge';
import { IconButton } from '@/design-system/icon-button';
import { ticketCode } from '@/shared/ticket-code';
import { Button } from '@/design-system/button';
import { ContextRemoveButton } from '@/design-system/context-remove-button';
import { supportContextLabel } from '@/shared/support-context-label';
import {
  subscribeSupport,
  SupportError,
  type SupportClient,
  type SupportContext,
  type SupportMessage,
  type SupportStreamPhase,
} from '@/services/support/index';
import {
  categoryIcons,
  categoryLabels,
  contextKindLabels,
  statusHints,
  statusLabels,
  statusTones,
  ticketLabel,
  date,
  day,
  shortDate,
  time,
} from './model';
import { SupportFailure, CommandFeedback } from './common';
import { useSupportCommand } from './use-command';
import { LinkItemDialog } from './link-dialog';

/** Messages per request; every page is loaded so the whole conversation is in one scroll. */
const MESSAGE_PAGE = 100;
/** Safety stop: 50 pages × 100 messages. */
const MAX_PAGES = 50;

const livePhase: Record<SupportStreamPhase, string> = {
  connecting: 'Connecting…',
  live: 'Live',
  reconnecting: 'Reconnecting…',
  unavailable: 'Live updates off',
  closed: 'Updates stopped',
};

export function TicketThread({
  client,
  id,
  onList,
  onContext,
}: {
  client: SupportClient;
  id: string;
  onList: () => void;
  onContext: (context: SupportContext) => void;
}) {
  const [epoch, setEpoch] = useState(0);
  const [body, setBody] = useState('');
  const [linking, setLinking] = useState(false);
  const [phase, setPhase] = useState<SupportStreamPhase>('connecting');
  const [connection, setConnection] = useState(0);
  const [denied, setDenied] = useState(false);
  const ownRevision = useRef<number | null>(null);
  const staleResets = useRef(0);
  const [sentMessages, setSentMessages] = useState<SupportMessage[]>([]);
  const acknowledgeOwnChange = useCallback((revision: number) => {
    if (ownRevision.current !== revision) return false;
    ownRevision.current = null;
    return true;
  }, []);
  /** Full reset: clears drafts and reloads from the first page (manual refresh, resync, lost access). */
  const reset = useCallback(() => {
    ownRevision.current = null;
    setSentMessages([]);
    const key = client.scope.key(['support', 'thread', id]);
    void client.scope.queryClient.cancelQueries({ queryKey: key });
    client.scope.queryClient.removeQueries({ queryKey: key });
    setBody('');
    setLinking(false);
    setEpoch((value) => value + 1);
  }, [client, id]);
  const query = useInfiniteQuery({
    queryKey: client.scope.key(['support', 'thread', id, epoch]),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      try {
        return await client.thread(id, pageParam, signal, MESSAGE_PAGE);
      } catch (error) {
        if (!signal.aborted && error instanceof SupportError) {
          if ([401, 403, 404].includes(error.problem.status ?? 0)) {
            reset();
            setDenied(true);
          } else if (pageParam && error.problem.status === 409 && staleResets.current < 2) {
            staleResets.current += 1;
            reset();
          }
        }
        throw error;
      }
    },
    getNextPageParam: (last) => last.messages.nextCursor,
    gcTime: 0,
    enabled: !denied,
  });
  const pages = query.data?.pages ?? [];
  const { hasNextPage, isFetchingNextPage, isError, fetchNextPage } = query;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isError && pages.length < MAX_PAGES)
      void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isError, pages.length, fetchNextPage]);

  const refreshMarkers = async () => {
    void client.scope.queryClient.invalidateQueries({
      queryKey: client.scope.key(['support', 'tickets']),
    });
    await query.refetch();
  };
  const handleReadHint = useEffectEvent(() => void refreshMarkers());
  // Someone else changed the ticket (usually a support reply): reload it in place, keep the draft.
  const handleRemoteChange = useEffectEvent(() => void query.refetch());
  useEffect(
    () =>
      denied
        ? undefined
        : subscribeSupport({
            session: client.session,
            ticketId: id,
            onReset: reset,
            onChanged: (revision) => {
              if (!acknowledgeOwnChange(revision)) handleRemoteChange();
              return true;
            },
            onIncoming: playSupportSound,
            onReadChanged: () => handleReadHint(),
            onPhase: setPhase,
            onDenied: () => {
              reset();
              setDenied(true);
            },
          }),
    [client, id, reset, connection, denied, acknowledgeOwnChange],
  );
  const ticket = pages.at(-1)?.ticket ?? null;
  const command = useSupportCommand(
    client,
    (_id, _kind, sent) => {
      if (sent && ticket && sent.revision === ticket.revision + 1) {
        ownRevision.current = sent.revision;
        if (sent.message) {
          const message = sent.message;
          setSentMessages((items) => [...items.filter((item) => item.id !== message.id), message]);
        }
        setBody('');
        setLinking(false);
        void query.refetch();
      } else reset();
      void client.scope.queryClient.invalidateQueries({
        queryKey: client.scope.key(['support', 'tickets']),
      });
    },
    reset,
    () => {
      reset();
      setDenied(true);
    },
  );
  const lost =
    denied ||
    (query.error instanceof SupportError &&
      [401, 403, 404].includes(query.error.problem.status ?? 0));
  const loaded = pages.flatMap((page) => page.messages.items);
  const messages = [
    ...loaded,
    ...sentMessages.filter((sent) => !loaded.some((item) => item.id === sent.id)),
  ];
  const observeMessages = useVisibleMessageRead({
    channel: id,
    sequences: query.isError || lost ? undefined : query.data ? loaded : undefined,
    readThrough: ticket?.readSequence ?? 0,
    hasUnread: Boolean(ticket?.unread),
    onRead: async (sequence) => {
      if (!ticket || query.isError || lost) return;
      await client.execute(client.prepareRead(ticket, sequence));
      await refreshMarkers();
    },
  });
  const scroller = useRef<HTMLDivElement>(null);
  const lastMessage = messages.at(-1)?.id;
  // Keep the newest message in view, like a chat.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [lastMessage]);
  const [copied, setCopied] = useState(false);
  const copyId = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  const current = lost ? null : ticket;
  const resolved = current?.status === 'resolved';
  const TopicIcon = current ? categoryIcons[current.category] : MessageSquare;
  return (
    <div className="support-page support-page--thread">
      <div>
        <Button tone="quiet" className="support-back" onClick={onList}>
          <ArrowLeft size={17} aria-hidden="true" />
          All conversations
        </Button>
      </div>
      {lost ? (
        <div className="support-notice" role="alert">
          <h2>Conversation unavailable</h2>
          <p>
            This conversation is no longer available to your account. Its content and drafts have
            been cleared.
          </p>
          <Button tone="secondary" onClick={onList}>
            Return to support
          </Button>
        </div>
      ) : query.isPending ? (
        <p role="status" className="support-loading">
          Loading the current conversation…
        </p>
      ) : query.isError && !current ? (
        <SupportFailure error={query.error} retry={reset} />
      ) : current ? (
        <div className="support-split support-split--thread">
          <section className="support-card support-conversation" aria-labelledby="thread-title">
            <div className="support-chat__head">
              <span className="support-avatar" aria-hidden="true">
                <TopicIcon size={18} />
              </span>
              <div className="support-chat__who">
                <h1 id="thread-title">{ticketLabel(current)}</h1>
                <span>
                  {ticketCode(current.id)} · Opened {shortDate(current.createdAt)}
                </span>
              </div>
              <div className="support-card__tools">
                <Badge
                  tone={statusTones[current.status]}
                  dot={current.status === 'waiting_for_streamer'}
                  className="support-status"
                >
                  {statusLabels[current.status]}
                </Badge>
                <span
                  className="support-live"
                  role="status"
                  data-phase={phase}
                  title="Replies appear here as soon as support sends them."
                >
                  <span className="support-live__dot" aria-hidden="true" />
                  {livePhase[phase]}
                </span>
                {phase === 'unavailable' ? (
                  <Button tone="quiet" onClick={() => setConnection((value) => value + 1)}>
                    Reconnect updates
                  </Button>
                ) : null}
                <IconButton label="Refresh conversation" onClick={reset}>
                  <RefreshCw size={16} aria-hidden="true" />
                </IconButton>
              </div>
            </div>
            <div
              className="support-chat__scroll"
              ref={scroller}
              tabIndex={0}
              role="region"
              aria-label="Messages"
            >
              {hasNextPage && isError ? (
                <p role="status" className="support-system">
                  Some newer messages couldn’t be loaded.
                  <Button tone="quiet" onClick={reset}>
                    Reload
                  </Button>
                </p>
              ) : hasNextPage || isFetchingNextPage ? (
                <p role="status" className="support-system">
                  Loading the rest of the conversation…
                </p>
              ) : null}
              <ol className="support-messages" ref={observeMessages}>
                {messages.map((message, index) => {
                  const staff = message.author !== 'streamer';
                  const newDay =
                    index === 0 || day(messages[index - 1]!.createdAt) !== day(message.createdAt);
                  return (
                    <li
                      key={message.id}
                      data-message-sequence={message.sequence}
                      className={'support-message support-message--' + message.author}
                    >
                      {newDay ? (
                        <p className="support-day" aria-hidden="true">
                          {day(message.createdAt)}
                        </p>
                      ) : null}
                      <div className="support-message__meta">
                        {staff ? (
                          <span className="support-avatar support-avatar--small" aria-hidden="true">
                            <Headset size={14} />
                          </span>
                        ) : null}
                        <strong>{staff ? 'Darve support' : 'You'}</strong>
                        <span aria-hidden="true">·</span>
                        <time dateTime={message.createdAt} title={date(message.createdAt)}>
                          {time(message.createdAt)}
                        </time>
                      </div>
                      <p
                        className={
                          'support-message__body' + (message.redacted ? ' support-muted' : '')
                        }
                      >
                        {message.redacted ? 'This message is no longer available.' : message.body}
                      </p>
                    </li>
                  );
                })}
              </ol>
              {!messages.length ? (
                <ContentState kind="empty" title="No messages yet" icon={MessageSquare} compact>
                  Messages in this conversation appear here.
                </ContentState>
              ) : null}
              <p className="support-system" data-status={current.status}>
                <Info size={15} aria-hidden="true" />
                {statusHints[current.status]}
              </p>
            </div>
            <form
              className="support-reply"
              onSubmit={(event) => {
                event.preventDefault();
                command.run(() => client.prepareReply(current, body));
              }}
            >
              <div className="support-composer">
                <label className="support-visually-hidden" htmlFor="support-reply-input">
                  Your reply
                </label>
                <textarea
                  id="support-reply-input"
                  className="support-composer__input"
                  required
                  maxLength={8000}
                  disabled={command.blocked}
                  value={body}
                  placeholder={
                    resolved ? 'Still need help? Write here to reopen…' : 'Write a reply…'
                  }
                  onChange={(event) => setBody(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && body.trim())
                      event.currentTarget.form?.requestSubmit();
                  }}
                />
                <span className="support-composer__bar">
                  <span className="support-counter">
                    {resolved
                      ? 'Sending reopens this conversation.'
                      : `${body.length.toLocaleString()} / 8,000`}
                  </span>
                  <Button type="submit" disabled={command.blocked || !body.trim()}>
                    <Send size={16} aria-hidden="true" />
                    {resolved ? 'Send and reopen' : 'Send reply'}
                  </Button>
                </span>
              </div>
              <p className="support-private">
                <Lock size={13} aria-hidden="true" />
                Only you and the Darve support team can see this conversation.
              </p>
            </form>
            <CommandFeedback command={command} />
          </section>
          <aside className="support-side">
            <section className="support-card" aria-labelledby="details-heading">
              <h2 id="details-heading">Ticket details</h2>
              <dl className="support-details">
                <div>
                  <dt>Ticket ID</dt>
                  <dd className="support-details__id">
                    <span>#{current.id.slice(0, 8)}</span>
                    <IconButton
                      label={copied ? 'Copied' : 'Copy ticket ID'}
                      onClick={() => void copyId(current.id.slice(0, 8))}
                    >
                      {copied ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <Copy size={14} aria-hidden="true" />
                      )}
                    </IconButton>
                  </dd>
                </div>
                <div>
                  <dt>Topic</dt>
                  <dd className="support-details__topic">
                    <TopicIcon size={14} aria-hidden="true" />
                    {categoryLabels[current.category]}
                  </dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{statusLabels[current.status]}</dd>
                </div>
                <div>
                  <dt>Opened</dt>
                  <dd title={date(current.createdAt)}>{shortDate(current.createdAt)}</dd>
                </div>
                <div>
                  <dt>Last activity</dt>
                  <dd title={date(current.updatedAt)}>{shortDate(current.updatedAt)}</dd>
                </div>
              </dl>
            </section>
            <section className="support-card support-contexts" aria-labelledby="context-heading">
              <h2 id="context-heading">Linked items</h2>
              {current.contexts.length ? (
                <ul className="support-context-list">
                  {current.contexts.map(({ kind, id: itemId, label, occurredAt }) => {
                    const name = supportContextLabel({ kind, label, occurredAt });
                    return (
                      <li key={kind + itemId}>
                        <span className="support-context-list__kind">
                          {contextKindLabels[kind]}
                        </span>
                        {kind === 'broadcast' ? (
                          <span className="support-context-list__name">{name}</span>
                        ) : (
                          <Button
                            tone="quiet"
                            className="support-context-list__name"
                            onClick={() => onContext({ kind, id: itemId })}
                          >
                            {name}
                          </Button>
                        )}
                        <ContextRemoveButton
                          label={name}
                          disabled={command.blocked}
                          onRemove={(reason) =>
                            command.run(() =>
                              client.prepareContext(
                                current,
                                { kind, id: itemId },
                                'revoke',
                                reason,
                              ),
                            )
                          }
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="support-contexts__empty">
                  <p>Nothing linked yet.</p>
                  <span>
                    Link a challenge, collection or stream so support sees exactly what you mean.
                  </span>
                </div>
              )}
              <Button tone="secondary" disabled={command.blocked} onClick={() => setLinking(true)}>
                <Plus size={16} aria-hidden="true" />
                Link an item
              </Button>
            </section>
          </aside>
          {linking ? (
            <LinkItemDialog
              client={client}
              linked={current.contexts}
              busy={command.blocked}
              onClose={() => setLinking(false)}
              feedback={<CommandFeedback command={command} />}
              onLink={(context, reason) =>
                command.run(() => client.prepareContext(current, context, 'add', reason))
              }
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
