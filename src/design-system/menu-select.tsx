import { useEffect, useId, useRef, useState } from 'react';

export type MenuSelectOption = {
  value: string;
  label: string;
  disabled?: boolean;
  status?: string | undefined;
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
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value);
  const label = selected?.label ?? placeholder ?? 'Choose…';

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    const initial =
      list.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]:enabled') ??
      list.current?.querySelector<HTMLButtonElement>('button:enabled');
    initial?.focus();
    return () => {
      document.removeEventListener('mousedown', onPointer);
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
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        const { key } = event;
        if (key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return;
        if (!open) {
          if (!disabled && (key === 'ArrowDown' || key === 'ArrowUp')) {
            event.preventDefault();
            setOpen(true);
          }
          return;
        }
        event.preventDefault();
        const items = Array.from(
          list.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [],
        );
        const current = items.findIndex((item) => item === document.activeElement);
        const next =
          key === 'Home'
            ? 0
            : key === 'End'
              ? items.length - 1
              : (current + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next]?.focus();
      }}
    >
      <button
        type="button"
        id={id}
        ref={trigger}
        className="ds-menu-select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel ? ariaLabel + ' · ' + label : undefined}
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
          ref={list}
          role="listbox"
          aria-labelledby={ariaLabelledby}
          aria-label={ariaLabelledby ? undefined : ariaLabel}
        >
          {options.map((option) => (
            <li key={option.value || '__empty'} role="presentation">
              <button
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={value === option.value}
                className={value === option.value ? 'is-active' : undefined}
                disabled={option.disabled}
                onClick={() => {
                  setOpen(false);
                  trigger.current?.focus();
                  if (option.value !== value) onChange(option.value);
                }}
              >
                <span className="ds-menu-select__option-label">{option.label}</span>
                {option.status && (
                  <span className="ds-menu-select__option-status" aria-hidden="true">
                    {option.status}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
