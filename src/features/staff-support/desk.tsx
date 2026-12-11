import { ticketStatus } from './ticket-status';
import { Badge } from '@/design-system/badge';
import { ContentState } from '@/design-system/content-state';
import { subscribeSupportList } from '@/services/support-live-list/index';
import {
  isSupportSoundMuted,
  playSupportSound,
  setSupportSoundMuted,
} from '@/services/support-sound/index';
import { SupportSoundToggle } from '@/design-system/support-sound';
import { ticketCode } from '@/shared/ticket-code';
import { useEffect, useEffectEvent, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { TextField } from '@/design-system/text-field';
import {
  StaffSupportError,
  type StaffSupportClient,
  type QueueItem,
  type StaffTicket,
} from '@/services/staff-support/index';
import { useStaffCommand } from './use-command';
import { CommandResult } from './command';
import { assignmentLabel } from './assignment';
import { staffError } from './error';
const categoryLabels = {
  account: 'Account',
  challenge: 'Challenge',
  stream: 'Stream',
  payments: 'Payments',
  technical: 'Technical',
  other: 'Other',
};
function relativeActivity(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(value)) / 60000));
  return minutes < 1
    ? 'Just now'
    : minutes < 60
      ? minutes + ' min ago'
      : minutes < 1440
        ? Math.floor(minutes / 60) + ' hr ago'
        : Math.floor(minutes / 1440) + ' days ago';
}
export function StaffDesk({
  client,
  onOpen,
}: {
  client: StaffSupportClient;
  onOpen: (id: string) => void;
}) {
  const [view, setView] = useState<'tickets' | 'queue'>('tickets'),
    [cursor, setCursor] = useState<string | null>(null),
    [previous, setPrevious] = useState<(string | null)[]>([]),
    [epoch, setEpoch] = useState(0),
    [claim, setClaim] = useState<QueueItem | null>(null),
    [reason, setReason] = useState('');
  const key = client.scope.key(['staff-support', 'desk']);
  const refresh = () => {
    void client.scope.queryClient.cancelQueries({ queryKey: key });
    client.scope.queryClient.removeQueries({ queryKey: key });
    setCursor(null);
    setPrevious([]);
    setClaim(null);
    setReason('');
    setEpoch((value) => value + 1);
  };
  const availability = useQuery({
    queryKey: [...key, 'availability', epoch],
    queryFn: ({ signal }) => client.availability(signal),
    gcTime: 0,
  });
  const permittedQueue =
    client.access.getSnapshot().role === 'OWNER_ADMIN' || availability.data?.available === true;
  const page = useQuery({
    queryKey: [...key, view, epoch, cursor],
    queryFn: ({ signal }) => client.page(view, cursor, signal),
    gcTime: 0,
    enabled: view !== 'queue' || permittedQueue,
  });
  const denied =
    page.error instanceof StaffSupportError &&
    [401, 403, 404].includes(page.error.problem.status ?? 0);
  const subscribedView = view === 'tickets' || permittedQueue ? view : null;
  const updateList = useEffectEvent(() => {
    void page.refetch();
  });
  const checkAccess = useEffectEvent((status: number) => {
    if (status === 401) void client.access.inspect();
    void availability.refetch();
    void page.refetch();
  });
  useEffect(() => {
    if (!subscribedView || denied) return;
    return subscribeSupportList({
      origin: client.access.origin,
      path:
        subscribedView === 'queue'
          ? '/admin/v1/support/queue/events'
          : '/admin/v1/support/tickets/events',
      authority: client.scope.signal,
      onRefresh: () => updateList(),
      onIncoming: playSupportSound,
      onDenied: (status) => checkAccess(status),
    });
  }, [client, denied, subscribedView]);
  const command = useStaffCommand(
    client,
    (id) => {
      refresh();
      if (id) onOpen(id);
    },
    refresh,
  );
  const changeView = (next: 'queue' | 'tickets') => {
    setView(next);
    refresh();
  };
  return (
    <div className="staff-work-page">
      <header>
        <h1>Support desk</h1>
        <p>
          {client.access.getSnapshot().role === 'OWNER_ADMIN'
            ? 'Review tickets across the support workspace.'
            : 'Work on your assigned conversations or explicitly claim queued work.'}
        </p>
      </header>
      <section className="staff-work-availability" aria-labelledby="availability-title">
        <div>
          <h2 id="availability-title">Your availability</h2>
          <p>
            Signing in does not opt you in. Existing assignments stay with you when you stop
            receiving new work.
          </p>
        </div>
        {availability.isPending ? (
          <p role="status">Checking availability…</p>
        ) : availability.isError ? (
          <p role="alert">{staffError(availability.error)}</p>
        ) : (
          <>
            <strong>
              {availability.data.available
                ? 'Available for new tickets'
                : 'Not available for new tickets'}
            </strong>
            <Button
              tone="secondary"
              disabled={command.blocked}
              onClick={() =>
                command.run(() =>
                  client.prepareAvailability(availability.data, !availability.data.available),
                )
              }
            >
              {availability.data.available
                ? 'Stop receiving new tickets'
                : 'Become available for tickets'}
            </Button>
          </>
        )}
      </section>
      <div className="staff-work-toolbar">
        <SupportSoundToggle readMuted={isSupportSoundMuted} saveMuted={setSupportSoundMuted} />
        <div role="group" aria-label="Ticket lists">
          <Button
            tone={view === 'tickets' ? 'primary' : 'quiet'}
            disabled={command.blocked}
            onClick={() => changeView('tickets')}
          >
            {client.access.getSnapshot().role === 'OWNER_ADMIN'
              ? 'All tickets'
              : 'Assigned tickets'}
          </Button>
          <Button
            tone={view === 'queue' ? 'primary' : 'quiet'}
            disabled={command.blocked}
            onClick={() => changeView('queue')}
          >
            Unassigned queue
          </Button>
        </div>
        <Button tone="quiet" onClick={refresh}>
          Refresh desk
        </Button>
      </div>
      {view === 'queue' && !permittedQueue ? (
        <div className="staff-work-notice">
          {availability.isPending ? (
            <p role="status">Checking availability…</p>
          ) : availability.isError ? (
            <p role="alert">{staffError(availability.error)}</p>
          ) : (
            <>
              <p>The unassigned queue is visible when you’re available to take new tickets.</p>
              <Button
                disabled={command.blocked}
                onClick={() =>
                  command.run(() => client.prepareAvailability(availability.data, true))
                }
              >
                Become available
              </Button>
            </>
          )}
        </div>
      ) : page.isPending ? (
        <p role="status">Loading current tickets…</p>
      ) : page.isError && (!page.data || denied) ? (
        <p role="alert">{staffError(page.error)}</p>
      ) : page.data ? (
        <>
          <ul className="staff-work-tickets">
            {page.data.items.map((item: QueueItem | StaffTicket) => (
              <li key={item.id}>
                <div className="staff-work-ticket-summary">
                  <span
                    className={
                      'staff-work-ticket-title' +
                      (item.unread ? ' staff-work-ticket-title--unread' : '')
                    }
                  >
                    {item.unread ? (
                      <span className="staff-work-ticket-dot" role="img" aria-label="Unread" />
                    ) : null}
                    {item.subject || categoryLabels[item.category]}
                  </span>
                  <p>
                    {item.creatorDisplayName || 'Unnamed creator'} ·{' '}
                    {relativeActivity(item.lastActivityAt)} ·{' '}
                    {item.lastMessageSide === 'staff'
                      ? 'Staff wrote last'
                      : item.lastMessageSide === 'creator'
                        ? 'Creator wrote last'
                        : 'No messages'}
                  </p>
                  <small>
                    {ticketCode(item.id)} · {item.messageCount}{' '}
                    {item.messageCount === 1 ? 'message' : 'messages'}{' '}
                    <Badge size="sm" tone={ticketStatus[item.status].tone}>
                      {ticketStatus[item.status].label}
                    </Badge>
                  </small>
                  {'assigneeId' in item && client.access.getSnapshot().role === 'OWNER_ADMIN' ? (
                    <p>Assignment: {assignmentLabel(item)}</p>
                  ) : null}
                  {item.messagePreview ? <p>{item.messagePreview}</p> : null}
                </div>
                {view === 'queue' ? (
                  <div>
                    <Button
                      tone="primary"
                      disabled={command.blocked || availability.data?.available !== true}
                      onClick={() =>
                        command.run(() => client.prepareClaim(item, 'Taking this ticket'))
                      }
                    >
                      Claim ticket
                    </Button>
                    <Button
                      tone="secondary"
                      disabled={command.blocked || availability.data?.available !== true}
                      onClick={() => {
                        setClaim(item);
                        setReason('Taking this ticket');
                      }}
                    >
                      Edit claim reason
                    </Button>
                  </div>
                ) : (
                  <Button tone="secondary" onClick={() => onOpen(item.id)}>
                    Open ticket
                  </Button>
                )}
              </li>
            ))}
          </ul>
          {!page.data.items.length ? (
            <ContentState kind="empty" title="No tickets" compact>
              Refresh to check for new work.
            </ContentState>
          ) : null}
          <div className="staff-work-toolbar">
            <Button
              tone="secondary"
              disabled={!previous.length || command.blocked}
              onClick={() => {
                setCursor(previous.at(-1) ?? null);
                setPrevious((items) => items.slice(0, -1));
              }}
            >
              Previous tickets
            </Button>
            <Button
              tone="secondary"
              disabled={!page.data.nextCursor || command.blocked}
              onClick={() => {
                setPrevious((items) => [...items, cursor]);
                setCursor(page.data.nextCursor);
              }}
            >
              Next tickets
            </Button>
          </div>
        </>
      ) : null}
      {claim ? (
        <section className="staff-work-confirm" aria-labelledby="claim-heading">
          <h2 id="claim-heading">Claim this queued ticket</h2>
          <p>
            Ticket {claim.id}. This requests assignment to your current staff identity. Another
            agent may claim it first.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              command.run(() => client.prepareClaim(claim, reason.trim() || 'Taking this ticket'));
            }}
          >
            <TextField
              label="Claim reason (optional)"
              value={reason}
              maxLength={2000}
              disabled={command.blocked}
              onChange={(event) => setReason(event.target.value)}
            />
            <Button type="submit" disabled={command.blocked}>
              Confirm ticket claim
            </Button>
            <Button
              tone="quiet"
              disabled={command.blocked}
              onClick={() => {
                setClaim(null);
                setReason('');
              }}
            >
              Cancel claim
            </Button>
          </form>
        </section>
      ) : null}
      <CommandResult command={command} />
    </div>
  );
}
