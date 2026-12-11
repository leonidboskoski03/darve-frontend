import { useState, type CSSProperties } from 'react';
import { Button } from '@/design-system/button';
import { Checkbox } from '@/design-system/checkbox';
import { Dialog } from '@/design-system/dialog';
import { ProviderMark } from '@/design-system/provider-mark';
import type { StreamDefaults } from './stream-defaults';

const platforms = [
  { id: 'twitch', name: 'Twitch' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'kick', name: 'Kick' },
] as const;

/** The same lengths the start step offers. */
const lengths = [15, 30, 45, 60] as const;

export function StreamSettingsDialog({
  open,
  value,
  onSave,
  onDismiss,
}: {
  open: boolean;
  value: StreamDefaults;
  onSave: (next: StreamDefaults) => void;
  onDismiss: () => void;
}) {
  return (
    <Dialog
      open={open}
      title="Stream settings"
      description="Tune the next collection. You confirm your live stream when you start."
      onDismiss={onDismiss}
      className="stream-settings"
    >
      {open ? <Form value={value} onSave={onSave} onCancel={onDismiss} /> : null}
    </Dialog>
  );
}

function Form({
  value,
  onSave,
  onCancel,
}: {
  value: StreamDefaults;
  onSave: (next: StreamDefaults) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const index = Math.max(0, lengths.indexOf(draft.duration as (typeof lengths)[number]));
  const twitch = draft.provider === 'twitch';
  return (
    <form
      className="ss-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ ...draft, context: draft.context.trim(), pin: twitch && draft.pin });
      }}
    >
      <fieldset className="ss-section">
        <legend className="ss-label">Platform</legend>
        <div className="ss-platforms">
          {platforms.map((item) => (
            <label key={item.id} className="ss-platform">
              <input
                type="radio"
                name="stream-platform"
                value={item.id}
                checked={draft.provider === item.id}
                onChange={() => setDraft({ ...draft, provider: item.id })}
              />
              <ProviderMark provider={item.id} size={30} />
              <span>{item.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="ss-section">
        <span className="ss-label">Stream</span>
        <p className="ss-note">Uses your current live broadcast on this platform.</p>
      </div>
      <div className="ss-section">
        <div className="ss-length-head">
          <label className="ss-label" htmlFor="stream-round-length">
            Round length
          </label>
          <output htmlFor="stream-round-length">
            {draft.duration}
            <small>s</small>
          </output>
        </div>
        <input
          id="stream-round-length"
          className="ss-range"
          type="range"
          min={0}
          max={lengths.length - 1}
          step={1}
          value={index}
          aria-valuetext={`${draft.duration} seconds`}
          style={{ '--fill': `${(index / (lengths.length - 1)) * 100}%` } as CSSProperties}
          onChange={(event) =>
            setDraft({ ...draft, duration: lengths[Number(event.target.value)] ?? 30 })
          }
        />
        <div className="ss-ticks" aria-hidden="true">
          {lengths.map((seconds) => (
            <span key={seconds}>{seconds}s</span>
          ))}
        </div>
      </div>
      <label className="ss-section">
        <span className="ss-label">
          Stream context <span className="ss-optional">Optional</span>
        </span>
        <input
          className="ds-input"
          maxLength={1000}
          value={draft.context}
          placeholder="What you're streaming right now"
          onChange={(event) => setDraft({ ...draft, context: event.target.value })}
        />
      </label>
      <Checkbox
        card
        checked={twitch && draft.pin}
        disabled={!twitch}
        onChange={(pin) => setDraft({ ...draft, pin })}
        hint={twitch ? undefined : 'Available for Twitch collections.'}
      >
        Replace an existing pinned chat message
      </Checkbox>
      <footer className="ss-foot">
        <Button tone="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit">Save changes</Button>
      </footer>
    </form>
  );
}
