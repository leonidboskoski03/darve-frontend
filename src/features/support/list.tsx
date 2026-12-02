import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, ArrowRight, MessageSquare } from 'lucide-react';
import { Button } from '@/design-system/button';
import type { SupportClient } from '@/services/support/index';
import { SupportError } from '@/services/support/index';
import {
  categoryLabels,
  ticketLabel,
  date,
  toSupportCategory,
  type SupportCategoryChoice,
} from './model';
import { SupportFailure, CommandFeedback } from './common';
import { useSupportCommand } from './use-command';

const CATEGORY_OPTIONS = Object.keys(categoryLabels) as SupportCategoryChoice[];

function CategoryMenu({
  value,
  disabled,
  onChange,
}: {
  value: SupportCategoryChoice;
  disabled?: boolean;
  onChange: (next: SupportCategoryChoice) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={'support-select' + (open ? ' is-open' : '')} ref={root}>
      <button
        type="button"
        className="support-select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen((next) => !next)}
      >
        <span>{categoryLabels[value]}</span>
      </button>
      {open ? (
        <ul
          className="support-select__menu"
          id={listId}
          role="listbox"
          aria-labelledby="support-category-label"
        >
          {CATEGORY_OPTIONS.map((option) => (
            <li key={option} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={value === option}
                className={value === option ? 'is-active' : undefined}
                onClick={() => {
                  onChange(option);
                  setOpen(false);
                }}
              >
                {categoryLabels[option]}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function TicketList({
  client,
  onOpen,
}: {
  client: SupportClient;
  onOpen: (id: string) => void;
}) {
  const [cursor, setCursor] = useState<string | null>(null);
  const [previous, setPrevious] = useState<(string | null)[]>([]);
  const [creating, setCreating] = useState(false);
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<SupportCategoryChoice>('account');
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
      onOpen(id);
    },
    refresh,
  );
  const denied =
    query.error instanceof SupportError &&
    [401, 403, 404].includes(query.error.problem.status ?? 0);
  return (
    <div className="support-page">
      <header className="support-heading">
        <div>
          <h1>Support</h1>
          <p>A private conversation with Darve about your account or stream.</p>
        </div>
        <Button disabled={creating || command.blocked || denied} onClick={() => setCreating(true)}>
          <Plus size={18} aria-hidden="true" />
          New ticket
        </Button>
      </header>
      {creating && !denied ? (
        <section className="support-compose" aria-labelledby="new-ticket-heading">
          <div className="support-compose__intro">
            <h2 id="new-ticket-heading">What do you need help with?</h2>
            <p>
              Explain what happened and what you expected. Keep passwords, payment details and
              access links out of your message.
            </p>
          </div>
          <form
            className="support-compose__form"
            onSubmit={(event) => {
              event.preventDefault();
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
              <CategoryMenu value={category} disabled={command.blocked} onChange={setCategory} />
            </div>
            <label className="ds-field">
              <span className="ds-field__label">Message</span>
              <textarea
                className="ds-input support-textarea"
                required
                maxLength={8000}
                value={body}
                disabled={command.blocked}
                placeholder="Describe the issue in a few sentences…"
                onChange={(event) => setBody(event.target.value)}
                aria-describedby="support-message-hint"
              />
            </label>
            <p className="support-muted" id="support-message-hint">
              {body.length.toLocaleString()} / 8,000 characters. Keep passwords, payment details and
              access links out of your message.
            </p>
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
                  setCategory('account');
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
          <CommandFeedback command={command} />
        </section>
      ) : null}
      <section aria-labelledby="ticket-list-heading">
        <div className="support-section-heading">
          <h2 id="ticket-list-heading">Your conversations</h2>
        </div>
        {query.isPending ? (
          <p role="status" className="support-loading">
            Loading your conversations…
          </p>
        ) : query.isError ? (
          <SupportFailure error={query.error} retry={refresh} />
        ) : (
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
                        <strong>{ticketLabel(ticket)}</strong>
                        <span>Updated {date(ticket.updatedAt)}</span>
                      </span>
                      {ticket.unread ? (
                        <span className="support-ticket__unread">{ticket.unread} unread</span>
                      ) : null}
                      <ArrowRight className="support-ticket__arrow" size={18} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="support-empty">
                <MessageSquare size={28} aria-hidden="true" />
                <h3>No conversations on this page</h3>
                <p>
                  Open a ticket to ask for help. Your conversation will stay here when you return.
                </p>
              </div>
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
        )}
      </section>
      <p className="support-disclaimer">
        Support replies appear in your conversation. Opening a ticket does not guarantee an
        immediate response.
      </p>
    </div>
  );
}
