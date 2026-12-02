import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, ArrowLeft, ArrowRight, Headset } from 'lucide-react';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { MenuSelect } from '@/design-system/menu-select';
import { PageIntro } from '@/design-system/page-intro';
import type { SupportClient } from '@/services/support/index';
import { SupportError } from '@/services/support/index';
import {
  categoryLabels,
  categoryOptions,
  ticketLabel,
  date,
  toSupportCategory,
  type SupportCategoryChoice,
} from './model';
import { SupportFailure, CommandFeedback } from './common';
import { useSupportCommand } from './use-command';

const categoryMenuOptions = categoryOptions.map((option) => ({
  value: option,
  label: categoryLabels[option],
}));

export function TicketList({
  client,
  onOpen,
}: {
  client: SupportClient;
  onOpen: (id: string) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [body, setBody] = useState('');
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [category, setCategory] = useState<SupportCategoryChoice>('account');
  const [epoch, setEpoch] = useState(0);
  const key = client.scope.key(['support', 'tickets', epoch]);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => client.tickets(null, signal),
    gcTime: 0,
  });
  const refresh = () => {
    void client.scope.queryClient.cancelQueries({
      queryKey: client.scope.key(['support', 'tickets']),
    });
    client.scope.queryClient.removeQueries({ queryKey: client.scope.key(['support', 'tickets']) });
    setEpoch((value) => value + 1);
  };
  const command = useSupportCommand(
    client,
    (id) => {
      setBody('');
      onOpen(id);
    },
    refresh,
  );
  const denied =
    query.error instanceof SupportError &&
    [401, 403, 404].includes(query.error.problem.status ?? 0);
  return (
    <div className="support-page">
      {creating && !denied ? (
        <>
          <div className="support-thread-chrome">
            <Button
              tone="quiet"
              className="support-back"
              disabled={command.blocked}
              onClick={() => {
                setCreating(false);
                setBody('');
                setBodyError(null);
                setCategory('account');
              }}
            >
              <ArrowLeft size={17} aria-hidden="true" />
              All conversations
            </Button>
          </div>
          <section className="support-compose" aria-labelledby="new-ticket-heading">
            <div className="support-compose__intro">
              <h2 id="new-ticket-heading">What do you need help with?</h2>
              <p>Explain what happened and what you expected.</p>
            </div>
            <form
              className="support-compose__form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (!body.trim()) {
                  setBodyError('Enter a message to create the ticket.');
                  return;
                }
                setBodyError(null);
                command.run(() =>
                  client.prepareCreate({
                    category: toSupportCategory(category),
                    body: category === 'other' ? `Other\n\n${body.trim()}` : body,
                    contexts: [],
                  }),
                );
              }}
            >
              <div className="ds-field">
                <span className="ds-field__label" id="support-category-label">
                  Category
                </span>
                <MenuSelect
                  value={category}
                  disabled={command.blocked}
                  aria-labelledby="support-category-label"
                  options={categoryMenuOptions}
                  onChange={(next) => setCategory(next as SupportCategoryChoice)}
                />
              </div>
              <label className="ds-field">
                <span className="ds-field__label">Message</span>
                <textarea
                  className="ds-input support-textarea"
                  maxLength={8000}
                  value={body}
                  disabled={command.blocked}
                  placeholder="Describe the issue in a few sentences…"
                  onChange={(event) => {
                    setBody(event.target.value);
                    setBodyError(null);
                  }}
                  aria-required="true"
                  aria-invalid={bodyError ? true : undefined}
                  aria-describedby={
                    bodyError
                      ? 'support-message-error support-message-hint'
                      : 'support-message-hint'
                  }
                />
                {bodyError ? (
                  <span id="support-message-error" className="ds-field__error" role="alert">
                    {bodyError}
                  </span>
                ) : null}
              </label>
              <div className="support-actions support-actions--compose">
                <Button type="submit" disabled={command.blocked || !body.trim()}>
                  Create ticket
                </Button>
                <p className="support-muted" id="support-message-hint">
                  {body.length.toLocaleString()} / 8,000
                </p>
              </div>
            </form>
            <CommandFeedback command={command} />
          </section>
        </>
      ) : (
        <>
          <PageIntro
            titleId="ticket-list-heading"
            title="All conversations"
            lede="A private conversation with Darve about your account or stream."
            actions={
              <Button disabled={command.blocked || denied} onClick={() => setCreating(true)}>
                <Plus size={18} aria-hidden="true" />
                New ticket
              </Button>
            }
          />
          <section aria-labelledby="ticket-list-heading">
            <div className="support-list-panel">
              {query.isPending ? (
                <LoadingState label="Loading your conversations…" />
              ) : query.isError ? (
                <SupportFailure error={query.error} retry={refresh} />
              ) : query.data.items.length ? (
                <ul className="support-ticket-list">
                  {query.data.items.map((ticket) => (
                    <li key={ticket.id}>
                      <button className="support-ticket" onClick={() => onOpen(ticket.id)}>
                        <span className="support-ticket__icon">
                          <Headset size={20} aria-hidden="true" />
                        </span>
                        <span className="support-ticket__summary">
                          <strong>{ticketLabel(ticket)}</strong>
                          <span>Updated {date(ticket.updatedAt)}</span>
                        </span>
                        {ticket.unread ? (
                          <span className="support-ticket__unread">{ticket.unread} unread</span>
                        ) : null}
                        <ArrowRight
                          className="support-ticket__arrow"
                          size={18}
                          aria-hidden="true"
                        />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="support-empty">
                  <Headset size={28} aria-hidden="true" />
                  <h3>No conversations yet</h3>
                  <p>
                    Open a ticket to ask for help. Your conversation will stay here when you return.
                  </p>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
