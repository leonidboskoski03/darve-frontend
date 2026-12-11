import { useState, type ReactNode } from 'react';
import { Layers, Radio, Trophy, type LucideIcon } from 'lucide-react';
import { Dialog } from '@/design-system/dialog';
import { Button } from '@/design-system/button';
import { TextField } from '@/design-system/text-field';
import type { SupportClient, SupportContext } from '@/services/support/index';
import { CreatorContextPicker } from './context-picker';
import { contextKindLabels } from './model';

const kinds: { kind: SupportContext['kind']; icon: LucideIcon; hint: string }[] = [
  { kind: 'challenge', icon: Trophy, hint: 'An accepted or past challenge' },
  { kind: 'round', icon: Layers, hint: 'A collection of viewer ideas' },
  { kind: 'broadcast', icon: Radio, hint: 'One of your streams' },
];

/** Three clear steps: what kind of item, which one, and why it matters. */
export function LinkItemDialog({
  client,
  linked,
  busy,
  onLink,
  onClose,
  feedback,
}: {
  client: SupportClient;
  linked: SupportContext[];
  busy: boolean;
  onLink: (context: SupportContext, reason: string) => void;
  onClose: () => void;
  /** Command errors, shown inside the dialog because the page behind it is inert. */
  feedback?: ReactNode;
}) {
  const [kind, setKind] = useState<SupportContext['kind']>('challenge');
  const [id, setId] = useState('');
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open
      title="Link an item"
      description="Support sees the item you link, so they know exactly what you mean. Only your own items can be linked."
      className="support-link-dialog"
      onDismiss={onClose}
    >
      <form
        className="support-link-steps"
        onSubmit={(event) => {
          event.preventDefault();
          onLink({ kind, id: id.trim() }, reason);
        }}
      >
        <fieldset className="support-link-step" disabled={busy}>
          <legend>
            <span className="support-link-step__number">1</span>
            What do you want to link?
          </legend>
          <div className="support-link-kinds">
            {kinds.map(({ kind: value, icon: Icon, hint }) => (
              <button
                key={value}
                type="button"
                className="support-link-kind"
                aria-pressed={kind === value}
                onClick={() => {
                  setKind(value);
                  setId('');
                }}
              >
                <Icon size={18} aria-hidden="true" />
                <strong>{contextKindLabels[value]}</strong>
                <span>{hint}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="support-link-step">
          <p className="support-link-step__title">
            <span className="support-link-step__number">2</span>
            Choose the {contextKindLabels[kind].toLowerCase()}
          </p>
          {/* All three lists load when the popup opens and stay mounted, so switching type is instant. */}
          <div className="support-link-pick">
            {kinds.map(({ kind: value }) => (
              <div key={value} hidden={value !== kind}>
                <CreatorContextPicker
                  client={client}
                  kind={value}
                  excluded={linked.filter((item) => item.kind === value).map((item) => item.id)}
                  value={value === kind ? id : ''}
                  onChange={setId}
                  disabled={busy}
                />
              </div>
            ))}
          </div>
        </div>
        <div className="support-link-step">
          <p className="support-link-step__title">
            <span className="support-link-step__number">3</span>
            Tell support why
          </p>
          <TextField
            label="Why is it related?"
            required
            maxLength={2000}
            disabled={busy}
            value={reason}
            placeholder="For example: this challenge didn’t show on my overlay"
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
        {feedback}
        <div className="support-link-actions">
          <Button tone="quiet" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy} disabled={busy || !reason.trim() || !id.trim()}>
            Link item
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
