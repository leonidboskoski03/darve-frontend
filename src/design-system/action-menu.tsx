import { useId, useRef, useState, type RefObject } from 'react';
import { Ellipsis } from 'lucide-react';
import { Button } from './button';
import { IconButton } from './icon-button';
import './action-menu.css';

type Action = { label: string; onSelect: () => void; danger?: boolean };

/** A disclosure for secondary commands, navigated with Tab like any other button group. */
export function ActionMenu({
  label,
  actions,
  disabled,
  triggerRef,
}: {
  label: string;
  actions: readonly Action[];
  disabled?: boolean;
  triggerRef?: RefObject<HTMLButtonElement | null>;
}) {
  const id = useId();
  const fallback = useRef<HTMLButtonElement>(null);
  const trigger = triggerRef ?? fallback;
  const [open, setOpen] = useState(false);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      className="ds-action-menu"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        event.stopPropagation();
        close();
      }}
    >
      <IconButton
        ref={trigger}
        label={label}
        disabled={disabled}
        aria-expanded={open && !disabled}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Ellipsis size={18} aria-hidden="true" />
      </IconButton>
      <div
        id={id}
        className="ds-action-menu__actions"
        role="group"
        aria-label={label}
        hidden={!open || disabled}
      >
        {actions.map(({ label: action, onSelect, danger }) => (
          <Button
            key={action}
            tone="quiet"
            className={danger ? 'ds-action-menu__danger' : undefined}
            onClick={() => {
              close();
              onSelect();
            }}
          >
            {action}
          </Button>
        ))}
      </div>
    </div>
  );
}
