import { useState, type CSSProperties } from 'react';
import { Button } from '@/design-system/button';
import { Checkbox } from '@/design-system/checkbox';
import { Dialog } from '@/design-system/dialog';
import { NumberStepper } from '@/design-system/number-stepper';
import { ProviderMark } from '@/design-system/provider-mark';
import type { StreamDefaults } from './stream-defaults';

const platforms = [
  { id: 'twitch', name: 'Twitch' },
  { id: 'youtube', name: 'YouTube' },
  { id: 'kick', name: 'Kick' },
] as const;

/** Round length: the backend accepts 1–60 whole seconds; the slider offers 10–60 in 5s steps. */
const minLength = 10;
const maxLength = 60;
const lengthStep = 5;
const marks = [10, 20, 30, 40, 50, 60] as const;
const clampLength = (value: number) =>
  Math.min(maxLength, Math.max(minLength, Math.round(value / lengthStep) * lengthStep));

/** The backend caps the creator's stream delay at one minute. */
const maxDelay = 60;

/** Stream delay is the creator's saved account setting (0–60 s); null while it can't be read. */
type Delay = { seconds: number | null; loading: boolean };

export function StreamSettingsDialog({
  open,
  value,
  delay,
  saving,
  error,
  onSave,
  onDismiss,
}: {
  open: boolean;
  value: StreamDefaults;
  delay: Delay;
  saving: boolean;
  error: string | null;
  onSave: (next: StreamDefaults, delaySeconds: number | null) => void;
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
      {open && !delay.loading ? (
        <Form
          value={value}
          delay={delay.seconds}
          saving={saving}
          error={error}
          onSave={onSave}
          onCancel={onDismiss}
        />
      ) : open ? (
        <p className="ss-note ss-loading">Loading your settings…</p>
      ) : null}
    </Dialog>
  );
}

function Form({
  value,
  delay,
  saving,
  error,
  onSave,
  onCancel,
}: {
  value: StreamDefaults;
  delay: number | null;
  saving: boolean;
  error: string | null;
  onSave: (next: StreamDefaults, delaySeconds: number | null) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const [delayText, setDelayText] = useState(delay === null ? '' : String(delay));
  const delayValue = delayText.trim() === '' ? 0 : Number(delayText);
  const delayValid = Number.isInteger(delayValue) && delayValue >= 0 && delayValue <= maxDelay;
  const fill = ((clampLength(draft.duration) - minLength) / (maxLength - minLength)) * 100;
  const twitch = draft.provider === 'twitch';
  return (
    <form
      className="ss-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!delayValid || saving) return;
        onSave(
          { ...draft, context: draft.context.trim(), pin: twitch && draft.pin },
          delay === null ? null : delayValue,
        );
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
          min={minLength}
          max={maxLength}
          step={lengthStep}
          value={clampLength(draft.duration)}
          aria-valuetext={`${draft.duration} seconds`}
          style={{ '--fill': `${fill}%` } as CSSProperties}
          onChange={(event) => setDraft({ ...draft, duration: Number(event.target.value) })}
        />
        <div className="ss-ticks">
          {marks.map((seconds) => (
            <button
              key={seconds}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              data-on={draft.duration === seconds || undefined}
              onClick={() => setDraft({ ...draft, duration: seconds })}
            >
              {seconds}s
            </button>
          ))}
        </div>
      </div>
      <div className="ss-pair">
        <div className="ss-section ss-delay">
          <label className="ss-label" htmlFor="stream-delay">
            Stream delay
          </label>
          <NumberStepper
            id="stream-delay"
            value={delayText}
            onChange={setDelayText}
            min={0}
            max={maxDelay}
            unit="sec"
            disabled={delay === null}
            invalid={!delayValid}
            describedBy="stream-delay-hint"
          />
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
        <p id="stream-delay-hint" className="ss-hint" data-error={!delayValid || undefined}>
          {delay === null
            ? 'Stream delay could not be loaded. Try again later.'
            : delayValid
              ? 'Match your OBS stream delay so chat ideas line up with what viewers see. Saved to your account.'
              : `Enter a whole number from 0 to ${maxDelay} seconds.`}
        </p>
      </div>
      {twitch ? (
        <Checkbox card checked={draft.pin} onChange={(pin) => setDraft({ ...draft, pin })}>
          Replace an existing pinned chat message
        </Checkbox>
      ) : null}
      {error ? (
        <p className="ss-error" role="alert">
          {error}
        </p>
      ) : null}
      <footer className="ss-foot">
        <Button tone="secondary" disabled={saving} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" busy={saving} disabled={!delayValid}>
          Save changes
        </Button>
      </footer>
    </form>
  );
}
