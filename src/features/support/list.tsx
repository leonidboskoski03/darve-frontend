import { TitleRow } from '@/design-system/info-tip';
import { Badge } from '@/design-system/badge';
import { ContentState } from '@/design-system/content-state';
import { subscribeSupportList } from '@/services/support-live-list/index';
import {
  isSupportSoundMuted,
  playSupportSound,
  setSupportSoundMuted,
} from '@/services/support-sound/index';
import { SupportSoundToggle } from '@/design-system/support-sound';
import { useEffect, useEffectEvent, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, ArrowRight, MessageSquare } from 'lucide-react';
import { CreatorContextPicker } from './context-picker';
import { Button } from '@/design-system/button';
import type { SupportClient, SupportTicket, SupportContext } from '@/services/support/index';
import { SupportError } from '@/services/support/index';
import { categoryLabels, statusLabels, ticketLabel, ticketReference, date } from './model';
import { SupportFailure, CommandFeedback } from './common';
import { useSupportCommand } from './use-command';

const statusTones = {
  open: 'neutral',
  in_progress: 'brand',
  waiting_for_streamer: 'warning',
  resolved: 'success',
} as const;

export function TicketList({
  client,
  onOpen,
  initialContext,
}: {
  client: SupportClient;
  onOpen: (id: string) => void;
  initialContext?: SupportContext | undefined;
}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [previous, setPrevious] = useState<(string | null)[]>([]);
  const [creating, setCreating] = useState(Boolean(initialContext));
  const [linked, setLinked] = useState(initialContext);
  const [contextKind, setContextKind] = useState<SupportContext['kind'] | ''>('');
  const [contextId, setContextId] = useState('');
  const [body, setBody] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>(
    initialContext?.kind === 'challenge' ? 'challenge' : initialContext ? 'stream' : 'account',
  );
  const [epoch, setEpoch] = useState(0);
  const key = client.scope.key(['support', 'tickets', epoch, cursor]);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => client.tickets(cursor, signal),
    gcTime: 0,
  });
  const refresh = () => {
    void client.scope.queryClient.cancelQueries({
      queryKey: client.scope.key(['support', 'tickets']),
    });
    client.scope.queryClient.removeQueries({ queryKey: client.scope.key(['support', 'tickets']) });
    setCursor(null);
    setPrevious([]);
    setEpoch((value) => value + 1);
  };
  const command = useSupportCommand(
    client,
    (id) => {
      setBody('');
      setSubject('');
      onOpen(id);
    },
    refresh,
  );
  const denied =
    query.error instanceof SupportError &&
    [401, 403, 404].includes(query.error.problem.status ?? 0);
  const updateList = useEffectEvent(() => {
    void query.refetch();
  });
  useEffect(() => {
    if (denied) return;
    return subscribeSupportList({
      origin: client.session.origin,
      path: '/api/support/tickets/events',
      authority: client.scope.signal,
      onRefresh: () => updateList(),
      onIncoming: playSupportSound,
      onDenied: (status) => {
        if (status === 401) void client.session.recheck();
        updateList();
      },
    });
  }, [client, denied]);
  return (
    <div className="support-page">
      <header className="support-heading">
        <div>
          <TitleRow
            topic="support"
            info="A private conversation with the Darve team about your account or stream."
          >
            <h1>Support</h1>
          </TitleRow>
          <p>A private conversation with Darve about your account or stream.</p>
        </div>
        <Button disabled={creating || command.blocked || denied} onClick={() => setCreating(true)}>
          <Plus size={18} aria-hidden="true" />
          New ticket
        </Button>
      </header>
      {creating && !denied ? (
        <section className="support-compose" aria-labelledby="new-ticket-heading">
          <h2 id="new-ticket-heading">What do you need help with?</h2>
          <p>
            Explain what happened and what you expected. Keep passwords, payment details and access
            links out of your message.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              command.run(() =>
                client.prepareCreate({
                  subject: subject.trim() || null,
                  category,
                  body,
                  contexts: linked
                    ? [linked]
                    : contextKind && contextId
                      ? [{ kind: contextKind, id: contextId }]
                      : [],
                }),
              );
            }}
          >
            <div className="ds-field">
              <label className="ds-field__label" htmlFor="support-category">
                Category
              </label>
              <select
                id="support-category"
                className="ds-input"
                value={category}
                disabled={command.blocked}
                onChange={(event) => setCategory(event.target.value as SupportTicket['category'])}
              >
                {Object.entries(categoryLabels).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <label className="ds-field">
              <span className="ds-field__label">Subject (optional)</span>
              <input
                className="ds-input"
                value={subject}
                maxLength={120}
                disabled={command.blocked}
                onChange={(event) => setSubject(event.target.value)}
              />
            </label>
            <label className="ds-field">
              <span className="ds-field__label">Message (required)</span>
              <textarea
                className="ds-input support-textarea"
                required
                maxLength={8000}
                value={body}
                disabled={command.blocked}
                onChange={(event) => setBody(event.target.value)}
                aria-describedby="support-message-hint"
              />
            </label>
            <p className="support-muted" id="support-message-hint">
              {body.length.toLocaleString()} / 8,000 characters. Server limits may be lower.
            </p>
            {linked ? (
              <div className="support-actions">
                <span>
                  {linked.kind === 'challenge'
                    ? 'This challenge'
                    : linked.kind === 'round'
                      ? 'This collection round'
                      : 'This broadcast'}{' '}
                  will be linked.
                </span>
                <Button
                  tone="quiet"
                  disabled={command.blocked}
                  onClick={() => setLinked(undefined)}
                >
                  Remove linked context
                </Button>
              </div>
            ) : (
              <>
                <label className="ds-field">
                  <span className="ds-field__label">Related context (optional)</span>
                  <select
                    className="ds-input"
                    value={contextKind}
                    disabled={command.blocked}
                    onChange={(event) => {
                      setContextKind(event.target.value as typeof contextKind);
                      setContextId('');
                    }}
                  >
                    <option value="">No related context</option>
                    <option value="challenge">Challenge</option>
                    <option value="round">Collection round</option>
                    <option value="broadcast">Broadcast</option>
                  </select>
                </label>
                {contextKind ? (
                  <CreatorContextPicker
                    key={contextKind}
                    client={client}
                    kind={contextKind}

                    value={contextId}
                    onChange={setContextId}
                    disabled={command.blocked}
                  />
                ) : null}
              </>
            )}
            <div className="support-actions">
              <Button type="submit" disabled={command.blocked || !body.trim()}>
                Create ticket
              </Button>
              <Button
                tone="quiet"
                disabled={command.blocked}
                onClick={() => {
                  setCreating(false);
                  setBody('');
                  setSubject('');
                  setLinked(undefined);
                  setContextKind('');
                  setContextId('');
                }}
              >
                Cancel ticket
              </Button>
            </div>
          </form>
          <CommandFeedback command={command} />
        </section>
      ) : null}
      <section aria-labelledby="ticket-list-heading">
        <div className="support-section-heading">
          <h2 id="ticket-list-heading">Your conversations</h2>
          <SupportSoundToggle readMuted={isSupportSoundMuted} saveMuted={setSupportSoundMuted} />
          <Button tone="quiet" onClick={refresh}>
            Refresh tickets
          </Button>
        </div>
        {query.isPending ? (
          <p role="status" className="support-loading">
            Loading your conversations…
          </p>
        ) : query.isError && (!query.data || denied) ? (
          <SupportFailure error={query.error} retry={refresh} />
        ) : query.data ? (
          <>
            {query.data.items.length ? (
              <ul className="support-ticket-list">
                {query.data.items.map((ticket) => (
                  <li key={ticket.id}>
                    <button className="support-ticket" onClick={() => onOpen(ticket.id)}>
                      <span className="support-ticket__icon">
                        <MessageSquare size={20} aria-hidden="true" />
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
                        <span>
                          {ticketReference(ticket)} · Updated {date(ticket.updatedAt)}
                        </span>
                      </span>
                      <Badge
                        tone={statusTones[ticket.status]}
                        dot={ticket.status === 'waiting_for_streamer'}
                      >
                        {statusLabels[ticket.status]}
                      </Badge>
                      <ArrowRight size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <ContentState kind="empty" title="No conversations on this page" icon={MessageSquare}>
                Open a ticket to ask for help. Your conversation will stay here when you return.
              </ContentState>
            )}
            <div className="support-pagination">
              <Button
                tone="secondary"
                disabled={!previous.length}
                onClick={() => {
                  setCursor(previous.at(-1) ?? null);
                  setPrevious((items) => items.slice(0, -1));
                }}
              >
                Previous tickets
              </Button>
              <Button
                tone="secondary"
                disabled={!query.data.nextCursor}
                onClick={() => {
                  setPrevious((items) => [...items, cursor]);
                  setCursor(query.data.nextCursor);
                }}
              >
                Next tickets
              </Button>
            </div>
          </>
        ) : null}
      </section>
      <p className="support-muted">
        Support replies appear in your conversation. Opening a ticket does not guarantee an
        immediate response.
      </p>
    </div>
  );
}
