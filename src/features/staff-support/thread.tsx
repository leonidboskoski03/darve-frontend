import { ticketStatus } from './ticket-status';
import { Badge } from '@/design-system/badge';
import { ticketCode } from '@/shared/ticket-code';
import { useVisibleMessageRead } from '@/design-system/use-visible-message-read';
import { playSupportSound } from '@/services/support-sound/index';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { ContextRemoveButton } from '@/design-system/context-remove-button';
import { supportContextLabel } from '@/shared/support-context-label';
import { assignmentLabel } from './assignment';
import { NavigationLink } from '@/design-system/navigation-link';
import { controlStyles } from '@/design-system/control-styles';
import {
  StaffSupportError,
  subscribeStaffSupport,
  type StaffSupportClient,
  type StaffMessage,
  type StaffSupportStreamPhase,
} from '@/services/staff-support/index';
import { useStaffCommand } from './use-command';
import { CommandResult } from './command';
import { staffError } from './error';
import { TicketActions } from './ticket-actions';
import { TicketRecovery } from './recovery';
import { StaffContextPicker } from './context';
import { TicketCoins } from './coins';

export function StaffThread({
  client,
  id,
  onList,
}: {
  client: StaffSupportClient;
  id: string;
  onList: () => void;
}) {
  const [kind, setKind] = useState<'messages' | 'notes'>('messages'),
    [cursor, setCursor] = useState<string | null>(null),
    [previous, setPrevious] = useState<(string | null)[]>([]),
    [epoch, setEpoch] = useState(0),
    [body, setBody] = useState(''),
    [phase, setPhase] = useState<StaffSupportStreamPhase>('connecting'),
    [connection, setConnection] = useState(0);
  const ownRevision = useRef<number | null>(null);
  const [sentMessages, setSentMessages] = useState<StaffMessage[]>([]);
  const acknowledgeOwnChange = useCallback((revision: number) => {
    if (ownRevision.current !== revision) return false;
    ownRevision.current = null;
    return true;
  }, []);
  const reset = useCallback(() => {
    ownRevision.current = null;
    setSentMessages([]);
    const key = client.scope.key(['staff-support', 'thread', id]);
    void client.scope.queryClient.cancelQueries({ queryKey: key });
    client.scope.queryClient.removeQueries({ queryKey: key });
    const recoveryKey = client.scope.key(['staff-support', 'recovery', id]);
    void client.scope.queryClient.cancelQueries({ queryKey: recoveryKey });
    client.scope.queryClient.removeQueries({ queryKey: recoveryKey });
    setCursor(null);
    setPrevious([]);
    setEpoch((value) => value + 1);
  }, [client, id]);
  const threadKey = client.scope.key(['staff-support', 'thread', id, epoch, kind, cursor]);
  const read = useQuery({
    queryKey: threadKey,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      try {
        return await client.thread(id, kind, cursor, signal);
      } catch (error) {
        if (!signal.aborted && error instanceof StaffSupportError) {
          if ([403, 404].includes(error.problem.status ?? 0)) onList();
          else if (cursor && error.problem.status === 409) reset();
        }
        throw error;
      }
    },
  });
  const refreshMarkers = async () => {
    void client.scope.queryClient.invalidateQueries({
      queryKey: client.scope.key(['staff-support', 'desk']),
    });
    await read.refetch();
  };
  const handleReadHint = useEffectEvent(() => void refreshMarkers());
  useEffect(
    () =>
      subscribeStaffSupport({
        session: client.access,
        ticketId: id,
        onReset: reset,
        onChanged: acknowledgeOwnChange,
        onIncoming: playSupportSound,
        onReadChanged: () => handleReadHint(),
        onPhase: setPhase,
        onDenied: onList,
      }),
    [client, id, reset, onList, connection, acknowledgeOwnChange],
  );
  const command = useStaffCommand(
    client,
    (_id, sent) => {
      setBody('');
      if (
        sent &&
        read.data &&
        client.scope.queryClient.getQueryData(threadKey) === read.data &&
        sent.revision ===
          read.data.ticket.staffRevision +
            (read.data.ticket.assigneeId === null && read.data.ticket.status !== 'resolved' ? 2 : 1)
      ) {
        ownRevision.current = sent.revision;
        setSentMessages((items) => [
          ...items.filter((item) => item.id !== sent.message.id),
          sent.message,
        ]);
        void read.refetch();
      } else reset();
      void client.scope.queryClient.invalidateQueries({
        queryKey: client.scope.key(['staff-support', 'desk']),
      });
    },
    reset,
  );
  const data = read.data;
  const messages = data
    ? [
        ...data.page.items,
        ...sentMessages.filter((sent) => !data.page.items.some((item) => item.id === sent.id)),
      ]
    : [];
  const notes = kind === 'notes';
  const observeMessages = useVisibleMessageRead({
    channel: id + ':' + kind,
    sequences: read.isError ? undefined : data?.page.items,
    readThrough: (notes ? data?.ticket.noteReadSequence : data?.ticket.readSequence) ?? 0,
    hasUnread: Boolean(notes ? data?.ticket.noteUnread : data?.ticket.unread),
    onRead: async (sequence) => {
      if (!data || read.isError) return;
      await client.execute(client.prepareTicket('read', data.ticket, { sequence, notes }));
      await refreshMarkers();
    },
  });
  const changeKind = (next: 'notes' | 'messages') => {
    setKind(next);
    setBody('');
    reset();
  };
  return (
    <div className="staff-work-page">
      <Button tone="quiet" onClick={onList}>
        Back to support desk
      </Button>
      <header>
        <h1>{!read.isError && data?.ticket.subject ? data.ticket.subject : ticketCode(id)}</h1>
        <p>
          {phase === 'live'
            ? 'Connected to ticket updates'
            : phase === 'unavailable'
              ? 'Live updates unavailable. Refresh current information.'
              : 'Checking for ticket updates…'}
        </p>
        <div className="staff-work-toolbar">
          <Button
            tone="secondary"
            onClick={() => {
              setBody('');
              reset();
            }}
          >
            Refresh ticket
          </Button>
          {phase === 'unavailable' ? (
            <Button tone="quiet" onClick={() => setConnection((value) => value + 1)}>
              Reconnect ticket updates
            </Button>
          ) : null}
        </div>
      </header>
      {read.isPending ? (
        <p role="status">Loading the current authorized ticket…</p>
      ) : read.isError ? (
        <p role="alert">{staffError(read.error)}</p>
      ) : data ? (
        <>
          <div className="staff-work-ticket-meta">
            {data.ticket.subject ? <span>{ticketCode(id)}</span> : null}
            <span>{data.ticket.category}</span>
            <Badge tone={ticketStatus[data.ticket.status].tone}>
              {ticketStatus[data.ticket.status].label}
            </Badge>
            <span>Assignment: {assignmentLabel(data.ticket)}</span>
          </div>
          <div className="staff-work-columns">
            <section aria-labelledby="staff-thread-heading">
              <div className="staff-work-toolbar" role="group" aria-label="Conversation visibility">
                <Button
                  tone={kind === 'messages' ? 'primary' : 'quiet'}
                  disabled={command.blocked}
                  onClick={() => changeKind('messages')}
                >
                  Creator conversation ({data.ticket.unread} unread)
                </Button>
                <Button
                  tone={kind === 'notes' ? 'primary' : 'quiet'}
                  disabled={
                    command.blocked ||
                    !client.access.getSnapshot().permissions.includes('tickets.note')
                  }
                  onClick={() => changeKind('notes')}
                >
                  Internal notes ({data.ticket.noteUnread} unread)
                </Button>
              </div>
              <h2 id="staff-thread-heading">
                {kind === 'messages' ? 'Creator conversation' : 'Internal staff notes'}
              </h2>
              {kind === 'notes' ? (
                <p className="staff-work-notice">
                  Internal only. Notes are never sent to the creator and have their own unread
                  position.
                </p>
              ) : (
                <p>
                  Public replies are visible to this ticket’s creator. Sending a reply alone does
                  not change ticket status.
                </p>
              )}
              <ol className="staff-work-messages" ref={observeMessages}>
                {messages.map((message) => (
                  <li
                    key={message.id}
                    data-message-sequence={message.sequence}
                    className={message.author === 'staff' ? 'staff-work-message-own' : undefined}
                  >
                    <div>
                      <strong>
                        {message.author === 'streamer'
                          ? data.ticket.creatorDisplayName || 'Creator'
                          : kind === 'notes'
                            ? 'Staff note'
                            : 'Darve support'}
                      </strong>
                      <time dateTime={message.createdAt}>
                        {new Date(message.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <p>
                      {message.redacted ? 'This message is no longer available.' : message.body}
                    </p>
                  </li>
                ))}
              </ol>
              {!messages.length ? (
                <p>No {kind === 'notes' ? 'notes' : 'messages'} on this page.</p>
              ) : null}
              <div className="staff-work-toolbar">
                <Button
                  tone="secondary"
                  disabled={!previous.length || command.blocked}
                  onClick={() => {
                    setSentMessages([]);
                    setCursor(previous.at(-1) ?? null);
                    setPrevious((items) => items.slice(0, -1));
                  }}
                >
                  Previous history
                </Button>
                <Button
                  tone="secondary"
                  disabled={!data.page.nextCursor || command.blocked}
                  onClick={() => {
                    setPrevious((items) => [...items, cursor]);
                    setSentMessages([]);
                    setCursor(data.page.nextCursor);
                  }}
                >
                  Next history
                </Button>
              </div>
              <form
                className="staff-work-compose"
                onSubmit={(event) => {
                  event.preventDefault();
                  command.run(() =>
                    client.prepareTicket(kind === 'notes' ? 'note' : 'reply', data.ticket, {
                      body,
                    }),
                  );
                }}
              >
                <h3>{kind === 'notes' ? 'Add an internal note' : 'Reply to the creator'}</h3>
                <label htmlFor="staff-work-body">
                  {kind === 'notes' ? 'Internal note (required)' : 'Creator reply (required)'}
                </label>
                <textarea
                  id="staff-work-body"
                  className="ds-input"
                  required
                  maxLength={8000}
                  disabled={command.blocked}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                />
                <p>
                  {body.length.toLocaleString()} / 8,000 characters. Server limits may be lower.
                  Drafts clear when current information is reloaded.
                </p>
                <Button type="submit" disabled={command.blocked || !body.trim()}>
                  {kind === 'notes' ? 'Save internal note' : 'Send creator reply'}
                </Button>
              </form>
            </section>
            <aside>
              <TicketActions
                key={epoch}
                client={client}
                ticket={data.ticket}
                disabled={command.blocked}
                command={command}
              />
              <section className="staff-work-context">
                <h2>Ticket context</h2>
                <p>Only this ticket’s currently authorized context is listed.</p>
                <ul>
                  {data.ticket.contexts.map(({ kind, id, label, occurredAt }) => {
                    const name = supportContextLabel({ kind, label, occurredAt });
                    return (
                      <li key={kind + id}>
                        <span>{name}</span>
                        {client.access.getSnapshot().role === 'OWNER_ADMIN' &&
                        client.access
                          .getSnapshot()
                          .permissions.includes('tickets.context.write') ? (
                          <ContextRemoveButton
                            label={name}
                            disabled={command.blocked}
                            onRemove={(reason) =>
                              command.run(() =>
                                client.prepareContext(data.ticket, { kind, id }, reason, 'revoke'),
                              )
                            }
                          />
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {!data.ticket.contexts.length ? <p>No context attached.</p> : null}
                {client.access.getSnapshot().role === 'OWNER_ADMIN' &&
                client.access.getSnapshot().permissions.includes('tickets.context.write') ? (
                  <StaffContextPicker
                    key={epoch}
                    client={client}
                    ticket={data.ticket}
                    command={command}
                  />
                ) : null}
              </section>
            </aside>
          </div>
          {client.access.getSnapshot().role === 'OWNER_ADMIN' &&
          client.access.getSnapshot().permissions.includes('coins.read') ? (
            <NavigationLink
              className={controlStyles('secondary')}
              to={'/coins?view=account&owner=' + data.ticket.ownerId}
            >
              Open coin account
            </NavigationLink>
          ) : null}
          {phase === 'live' &&
          (client.access.getSnapshot().permissions.includes('coins.assigned.read') ||
            client.access.getSnapshot().permissions.includes('coins.read')) ? (
            <TicketCoins key={'coins:' + epoch} client={client} id={id} epoch={epoch} />
          ) : null}
          {client.access.getSnapshot().role === 'OWNER_ADMIN' &&
          client.access.getSnapshot().permissions.includes('tickets.context.write') ? (
            <TicketRecovery
              key={'recovery:' + epoch}
              client={client}
              ticket={data.ticket}
              command={command}
              epoch={epoch}
            />
          ) : null}
        </>
      ) : null}
      <CommandResult command={command} />
    </div>
  );
}
