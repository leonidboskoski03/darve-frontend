import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import './checkbox.css';

/**
 * A checkbox with Darve's own box and tick. The real input stays in the page (visually hidden),
 * so labels, keyboard, forms and screen readers work as with a native checkbox.
 */
export function Checkbox({
  checked,
  onChange,
  disabled = false,
  children,
  hint,
  card = false,
  className,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  /** The label. */
  children: ReactNode;
  /** Optional smaller line under the label. */
  hint?: ReactNode;
  /** Show as a bordered, clickable card. */
  card?: boolean;
  className?: string;
}) {
  return (
    <label
      className={['ds-checkbox', card ? 'ds-checkbox--card' : '', className]
        .filter(Boolean)
        .join(' ')}
      data-checked={checked || undefined}
      data-disabled={disabled || undefined}
    >
      <input
        type="checkbox"
        className="ds-checkbox__input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="ds-checkbox__box" aria-hidden="true">
        <Check size={14} strokeWidth={3.25} />
      </span>
      <span className="ds-checkbox__text">
        <span className="ds-checkbox__label">{children}</span>
        {hint ? <span className="ds-checkbox__hint">{hint}</span> : null}
      </span>
    </label>
  );
}
