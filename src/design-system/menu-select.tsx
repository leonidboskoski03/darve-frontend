import { useEffect, useId, useRef, useState } from 'react';

export type MenuSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
};

type MenuSelectProps = {
  value: string;
  options: readonly MenuSelectOption[];
  onChange: (next: string) => void;
  disabled?: boolean;
  id?: string;
  className?: string;
  wide?: boolean;
  placeholder?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
};

export function MenuSelect({
  value,
  options,
  onChange,
  disabled,
  id,
  className,
  wide,
  placeholder,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledby,
}: MenuSelectProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value);
  const label = selected?.label ?? placeholder ?? 'Choose…';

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
    <div
      className={[
        'ds-menu-select',
        wide ? 'ds-menu-select--wide' : null,
        open ? 'is-open' : null,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      ref={root}
    >
      <button
        type="button"
        id={id}
        className="ds-menu-select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        disabled={disabled}
        onClick={() => setOpen((next) => !next)}
      >
        <span className={'ds-menu-select__value' + (!selected ? ' is-placeholder' : '')}>
          {label}
        </span>
      </button>
      {open ? (
        <ul
          className="ds-menu-select__menu"
          id={listId}
          role="listbox"
          aria-labelledby={ariaLabelledby}
          aria-label={ariaLabelledby ? undefined : ariaLabel}
        >
          {options.map((option) => (
            <li key={option.value || '__empty'} role="presentation">
              <button
                type="button"
                role="option"
                aria-selected={value === option.value}
                className={value === option.value ? 'is-active' : undefined}
                disabled={option.disabled}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
