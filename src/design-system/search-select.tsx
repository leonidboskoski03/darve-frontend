import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { MenuSelectOption } from './menu-select';

/**
 * Select with a search box for long option lists (for example countries). The list
 * opens in the page flow, so it also works inside dialogs that clip overflow.
 */
export function SearchSelect({
  value,
  options,
  onChange,
  disabled,
  id,
  placeholder = 'Choose…',
  searchLabel = 'Search',
  emptyLabel = 'No matches',
  'aria-labelledby': ariaLabelledby,
}: {
  value: string;
  options: readonly MenuSelectOption[];
  onChange: (next: string) => void;
  disabled?: boolean | undefined;
  id?: string | undefined;
  placeholder?: string | undefined;
  searchLabel?: string | undefined;
  emptyLabel?: string | undefined;
  'aria-labelledby'?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const control = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selected = options.find((option) => option.value === value);
  const needle = query.trim().toLocaleLowerCase();
  const matches = needle
    ? options.filter(
        (option) =>
          option.label.toLocaleLowerCase().includes(needle) ||
          option.value.toLocaleLowerCase() === needle,
      )
    : options;
  const current = matches[Math.min(active, matches.length - 1)];

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const onPointer = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  function close() {
    setOpen(false);
    setQuery('');
    control.current?.focus();
  }
  function choose(option: MenuSelectOption | undefined) {
    if (!option || option.disabled) return;
    onChange(option.value);
    close();
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((index) => Math.max(0, Math.min(matches.length - 1, index + step)));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(current);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  return (
    <div
      className={['ds-menu-select', 'ds-search-select', open ? 'is-open' : null]
        .filter(Boolean)
        .join(' ')}
      ref={root}
    >
      <button
        ref={control}
        type="button"
        id={id}
        className="ds-menu-select__control"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={ariaLabelledby}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className={'ds-menu-select__value' + (!selected ? ' is-placeholder' : '')}>
          {selected?.label ?? placeholder}
        </span>
      </button>
      {open ? (
        <div className="ds-search-select__panel">
          <input
            ref={search}
            type="search"
            className="ds-search-select__search"
            role="combobox"
            aria-label={searchLabel}
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={current ? `${listId}-${current.value}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            placeholder={searchLabel}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKey}
          />
          <ul
            className="ds-search-select__list"
            id={listId}
            role="listbox"
            aria-label={searchLabel}
          >
            {matches.map((option) => (
              <li
                key={option.value}
                id={`${listId}-${option.value}`}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                className={[
                  option.value === value ? 'is-selected' : null,
                  option === current ? 'is-active' : null,
                ]
                  .filter(Boolean)
                  .join(' ')}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(option)}
              >
                {option.label}
              </li>
            ))}
            {matches.length === 0 ? (
              <li className="ds-search-select__empty" role="presentation">
                {emptyLabel}
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
