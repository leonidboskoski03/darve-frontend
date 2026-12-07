import { cloneElement, useId, useState, type ReactElement } from 'react';
import './overlays.css';

type TooltipProps = {
  /** Short supporting text. Never the only place important information lives. */
  label: string;
  /** One focusable element, e.g. a Button or link. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
  placement?: 'top' | 'bottom';
};

/** Shows on hover and keyboard focus, hides on Escape; linked with aria-describedby. */
export function Tooltip({ label, children, placement = 'top' }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span
      className="ds-tooltip"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') setOpen(false);
      }}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        id={id}
        role="tooltip"
        className={`ds-tooltip__bubble ds-tooltip__bubble--${placement}`}
        data-open={open ? 'true' : undefined}
      >
        {label}
      </span>
    </span>
  );
}
