import { Minus, Plus } from 'lucide-react';
import './number-stepper.css';

/**
 * Whole-number field with − / + buttons and an optional unit. The text stays editable; the
 * buttons clamp to min/max. Validation messages belong to the caller.
 */
export function NumberStepper({
  id,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  label,
  disabled = false,
  invalid = false,
  describedBy,
}: {
  id?: string;
  /** Raw text, so a half-typed value is not reformatted under the cursor. */
  value: string;
  onChange: (next: string) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  /** Accessible name when no visible <label> points at `id`. */
  label?: string;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
}) {
  const parsed = value.trim() === '' ? min : Number(value);
  const current = Number.isFinite(parsed) ? Math.round(parsed) : min;
  const nudge = (delta: number) => onChange(String(Math.min(max, Math.max(min, current + delta))));
  return (
    <span
      className="ds-stepper"
      data-disabled={disabled || undefined}
      data-invalid={invalid || undefined}
    >
      <button
        type="button"
        className="ds-stepper__button"
        aria-label={`Decrease by ${step}`}
        disabled={disabled || current <= min}
        onClick={() => nudge(-step)}
      >
        <Minus size={15} aria-hidden="true" />
      </button>
      <span className="ds-stepper__value">
        <input
          id={id}
          className="ds-stepper__input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          role="spinbutton"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={Number.isFinite(parsed) ? parsed : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={value}
          disabled={disabled}
          onChange={(event) => {
            // Digits only, never above max: typing 132 with max 60 shows 60.
            const digits = event.target.value.replace(/\D/g, '').slice(0, 4);
            onChange(digits === '' ? '' : String(Math.min(max, Number(digits))));
          }}
          onBlur={() => {
            if (value.trim() === '') onChange(String(min));
          }}
          // Sized to the digits typed, so the number and its unit stay centred together.
          style={{ width: `${Math.max(1, value.length) + 0.15}ch` }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              nudge(step);
            } else if (event.key === 'ArrowDown') {
              event.preventDefault();
              nudge(-step);
            }
          }}
        />
        {unit ? (
          <span className="ds-stepper__unit" aria-hidden="true">
            {unit}
          </span>
        ) : null}
      </span>
      <button
        type="button"
        className="ds-stepper__button"
        aria-label={`Increase by ${step}`}
        disabled={disabled || current >= max}
        onClick={() => nudge(step)}
      >
        <Plus size={15} aria-hidden="true" />
      </button>
    </span>
  );
}
