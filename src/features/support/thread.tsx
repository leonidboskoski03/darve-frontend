import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { subscribeSupport, SupportError, type SupportClient } from '@/services/support/index';
import { ticketLabel, date } from './model';
import { SupportFailure, CommandFeedback } from './common';
import { useSupportCommand } from './use-command';

export function TicketThread({
  client,
  id,
  onList,
}: {
  client: SupportClient;
  id: string;
  onList: () => void;
}) {
  const [epoch, setEpoch] = useState(0);
  const [body, setBody] = useState('');
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [denied, setDenied] = useState(false);
  const markedSequence = useRef(0);
  const reset = useCallback(() => {
    const key = client.scope.key(['support', 'thread', id]);
    void client.scope.queryClient.cancelQueries({ queryKey: key });
    client.scope.queryClient.removeQueries({ queryKey: key });
    setBody('');
    setEpoch((value) => value + 1);
  }, [client, id]);
  useEffect(
    () =>
      denied
        ? undefined
        : subscribeSupport({
            session: client.session,
            ticketId: id,
            onReset: reset,
            onPhase: () => {},
            onDenied: () => {
              reset();
              setDenied(true);
            },
          }),
    [client, id, reset, denied],
  );
  const query = useQuery({
    queryKey: client.scope.key(['support', 'thread', id, epoch]),
    queryFn: async ({ signal }) => {
      try {
        return await client.thread(id, null, signal);
      } catch (error) {
        if (!signal.aborted && error instanceof SupportError) {
          if ([401, 403, 404].includes(error.problem.status ?? 0)) {
            reset();
            setDenied(true);
          }
        }
        throw error;
      }
    },
    gcTime: 0,
    enabled: !denied,
  });
  const command = useSupportCommand(
    client,
    () => {
      reset();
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
  const data = query.data;
  const maximum = data?.messages.items.at(-1)?.sequence ?? 0;

  useEffect(() => {
    if (!data || lost || maximum <= data.ticket.readSequence) return;
    if (maximum <= markedSequence.current) return;
    markedSequence.current = maximum;
    let cancelled = false;
    void (async () => {
      try {
        const attempt = client.prepareRead(data.ticket, maximum);
        await client.execute(attempt);
        if (cancelled) return;
        void client.scope.queryClient.invalidateQueries({
          queryKey: client.scope.key(['support', 'tickets']),
        });
      } catch {
        if (!cancelled) markedSequence.current = data.ticket.readSequence;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, data, lost, maximum]);

  return (
    <div className="support-page support-page--thread">
      <div className="support-thread-chrome">
        <Button tone="quiet" className="support-back" onClick={onList}>
          <ArrowLeft size={17} aria-hidden="true" />
          All conversations
        </Button>
      </div>
      <header className="support-heading support-heading--thread">
        <h1>{data && !lost ? ticketLabel(data.ticket) : 'Support conversation'}</h1>
      </header>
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
        <LoadingState label="Loading the current conversation…" />
      ) : query.isError ? (
        <SupportFailure error={query.error} retry={reset} />
      ) : data ? (
        <section className="support-conversation" aria-labelledby="messages-heading">
          <h2 id="messages-heading" className="sr-only">
            Conversation
          </h2>
          <ol className="support-messages">
            {data.messages.items.map((message) => {
              const fromYou = message.author === 'streamer';
              return (
                <li
                  key={message.id}
                  className={'support-message' + (fromYou ? ' is-you' : ' is-staff')}
                >
                  <div className="support-message__meta">
                    <strong>{fromYou ? 'You' : 'Darve support'}</strong>
                    <time dateTime={message.createdAt}>{date(message.createdAt)}</time>
                  </div>
                  <p className={message.redacted ? 'support-muted' : undefined}>
                    {message.redacted ? 'This message is no longer available.' : message.body}
                  </p>
                </li>
              );
            })}
          </ol>
          {!data.messages.items.length ? (
            <p className="support-muted support-messages-empty">
              No messages yet. Write your reply below.
            </p>
          ) : null}
          <form
            className="support-reply"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!body.trim()) {
                setBodyError('Enter a reply before sending.');
                return;
              }
              setBodyError(null);
              command.run(() => client.prepareReply(data.ticket, body));
            }}
          >
            <label className="ds-field support-reply__field">
              <span className="sr-only">Your message</span>
              <textarea
                className="ds-input support-textarea support-reply__input"
                maxLength={8000}
                disabled={command.blocked}
                value={body}
                placeholder={
                  data.ticket.status === 'resolved'
                    ? 'Reply to reopen this conversation…'
                    : 'Write a reply…'
                }
                onChange={(event) => {
                  setBody(event.target.value);
                  setBodyError(null);
                }}
                aria-required="true"
                aria-invalid={bodyError ? true : undefined}
                aria-describedby={bodyError ? 'support-reply-error' : undefined}
              />
              {bodyError ? (
                <span id="support-reply-error" className="ds-field__error" role="alert">
                  {bodyError}
                </span>
              ) : null}
            </label>
            <div className="support-reply__bar">
              <span className="support-muted">{body.length.toLocaleString()} / 8,000</span>
              <Button type="submit" disabled={command.blocked || !body.trim()}>
                {data.ticket.status === 'resolved' ? 'Send and reopen' : 'Send'}
              </Button>
            </div>
          </form>
          <CommandFeedback command={command} />
        </section>
      ) : null}
    </div>
  );
}
