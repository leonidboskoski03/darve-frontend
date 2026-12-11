import { useState } from 'react';
import { ArrowLeft, Link2, ShieldAlert, Bell, MessageSquareText } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Checkbox } from '@/design-system/checkbox';
import { MenuSelect } from '@/design-system/menu-select';
import { PageIntro } from '@/design-system/page-intro';
import type { SupportClient, SupportContext, SupportTicket } from '@/services/support/index';
import { CreatorContextPicker } from './context-picker';
import { CommandFeedback } from './common';
import { categoryHints, categoryLabels, categoryOrder, contextKindLabels } from './model';
import { useSupportCommand } from './use-command';

const linkedCopy = {
  challenge: 'This challenge will be linked.',
  round: 'This collection will be linked.',
  broadcast: 'This stream will be linked.',
} as const;

/** The "new ticket" view: one clear form, with what to include beside it. */
export function NewTicket({
  client,
  initialContext,
  initialCategory = 'account',
  onCreated,
  onCancel,
}: {
  client: SupportClient;
  initialContext?: SupportContext | undefined;
  initialCategory?: SupportTicket['category'];
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  const [linked, setLinked] = useState(initialContext);
  const [contextKind, setContextKind] = useState<SupportContext['kind'] | ''>('');
  const [contextId, setContextId] = useState('');
  const [body, setBody] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicket['category']>(initialCategory);
  const command = useSupportCommand(
    client,
    (id) => {
      setBody('');
      setSubject('');
      onCreated(id);
    },
    () => undefined,
  );
  return (
    <div className="support-page">
      <div>
        <Button tone="quiet" className="support-back" disabled={command.blocked} onClick={onCancel}>
          <ArrowLeft size={17} aria-hidden="true" />
          All conversations
        </Button>
      </div>
      <PageIntro
        level={1}
        titleId="new-ticket-heading"
        title="New support ticket"
        info={{
          topic: 'new tickets',
          label: 'Tell the Darve team what went wrong. They reply in this conversation.',
        }}
      />
      <div className="support-split">
        <section className="support-card support-compose" aria-labelledby="new-ticket-heading">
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
            <fieldset className="support-topics" disabled={command.blocked}>
              <legend className="ds-field__label">What is it about?</legend>
              {categoryOrder.map((value) => (
                <Checkbox
                  key={value}
                  card
                  className="support-topic"
                  checked={category === value}
                  disabled={command.blocked}
                  hint={categoryHints[value]}
                  onChange={() => setCategory(value)}
                >
                  {categoryLabels[value]}
                </Checkbox>
              ))}
            </fieldset>
            <label className="ds-field">
              <span className="ds-field__label">Subject (optional)</span>
              <input
                className="ds-input"
                value={subject}
                maxLength={120}
                placeholder="For example: My overlay doesn’t show the challenge"
                disabled={command.blocked}
                onChange={(event) => setSubject(event.target.value)}
              />
            </label>
            <label className="ds-field">
              <span className="ds-field__label">Message</span>
              <textarea
                className="ds-input support-textarea"
                required
                maxLength={8000}
                value={body}
                placeholder="What happened, when did it happen, and what did you expect?"
                disabled={command.blocked}
                onChange={(event) => setBody(event.target.value)}
                aria-describedby="support-message-hint"
              />
            </label>
            <span className="support-counter" id="support-message-hint">
              {body.length.toLocaleString()} / 8,000
            </span>
            <div className="support-link-field">
              {linked ? (
                <div className="support-linked">
                  <Link2 size={16} aria-hidden="true" />
                  <span>{linkedCopy[linked.kind]}</span>
                  <Button
                    tone="quiet"
                    disabled={command.blocked}
                    onClick={() => setLinked(undefined)}
                  >
                    Don’t link it
                  </Button>
                </div>
              ) : (
                <>
                  <div className="ds-field">
                    <span className="ds-field__label" id="support-link-kind">
                      Link an item (optional)
                    </span>
                    <MenuSelect
                      aria-labelledby="support-link-kind"
                      value={contextKind}
                      disabled={command.blocked}
                      options={[
                        { value: '', label: 'Nothing' },
                        ...(Object.keys(contextKindLabels) as SupportContext['kind'][]).map(
                          (value) => ({
                            value,
                            label: contextKindLabels[value],
                          }),
                        ),
                      ]}
                      onChange={(next) => {
                        setContextKind(next as typeof contextKind);
                        setContextId('');
                      }}
                    />
                  </div>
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
            </div>
            <div className="support-actions">
              <Button type="submit" disabled={command.blocked || !body.trim()}>
                Send to support
              </Button>
              <Button tone="quiet" disabled={command.blocked} onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </form>
          <CommandFeedback command={command} />
        </section>
        <aside className="support-card support-guide" aria-labelledby="support-tips-heading">
          <h2 id="support-tips-heading">Before you send</h2>
          <ul className="support-guide__list">
            <li>
              <MessageSquareText size={18} aria-hidden="true" />
              <span>
                <strong>Be specific.</strong> Say what you clicked, what happened and roughly when.
              </span>
            </li>
            <li>
              <Link2 size={18} aria-hidden="true" />
              <span>
                <strong>Link the item.</strong> A linked challenge, collection or stream lets
                support see exactly what you mean. Only your own items can be linked.
              </span>
            </li>
            <li>
              <Bell size={18} aria-hidden="true" />
              <span>
                <strong>Replies come here.</strong> Darve shows a notification when support answers.
                Replies aren’t instant.
              </span>
            </li>
            <li>
              <ShieldAlert size={18} aria-hidden="true" />
              <span>
                <strong>Keep secrets out.</strong> Never share passwords, payment details or your
                Browser Source link.
              </span>
            </li>
          </ul>
        </aside>
      </div>
    </div>
  );
}
