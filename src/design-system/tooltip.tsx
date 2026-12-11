import { cloneElement, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import './overlays.css';

type TooltipProps = {
  /** Short supporting text. Never the only place important information lives. */
  label: string;
  /** One focusable element, e.g. a Button or link. */
  children: ReactElement<{ 'aria-describedby'?: string }>;
  placement?: 'top' | 'bottom';
};

const EDGE = 8;

/** The box the bubble must stay inside: the nearest ancestor that clips sideways, or the viewport. */
function visibleBox(element: HTMLElement) {
  let left = 0;
  let right = document.documentElement.clientWidth;
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).overflowX === 'visible') continue;
    const rect = node.getBoundingClientRect();
    left = Math.max(left, rect.left);
    right = Math.min(right, rect.right);
  }
  return { left: left + EDGE, right: right - EDGE };
}

/** The top edge the bubble must stay below: clipping ancestors and the viewport. */
function visibleTop(element: HTMLElement) {
  let top = 0;
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (getComputedStyle(node).overflowY === 'visible') continue;
    top = Math.max(top, node.getBoundingClientRect().top);
  }
  return top + EDGE;
}

/** True when a sticky or fixed layer (such as the page header) is painted where the bubble would go. */
function coveredAt(trigger: HTMLElement, x: number, y: number) {
  for (let node = document.elementFromPoint(x, y); node; node = node.parentElement) {
    if (node.contains(trigger)) return false;
    const position = getComputedStyle(node).position;
    if (position === 'sticky' || position === 'fixed') return true;
  }
  return false;
}

/** Shows on hover and keyboard focus, hides on Escape; linked with aria-describedby. */
export function Tooltip({ label, children, placement = 'top' }: TooltipProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState(placement);
  const bubble = useRef<HTMLSpanElement>(null);
  // Centred on its trigger, but slid sideways when that would cross a clipping edge.
  useLayoutEffect(() => {
    const element = bubble.current;
    if (!open || !element) return;
    element.style.setProperty('--ds-tooltip-shift', '0px');
    const rect = element.getBoundingClientRect();
    const box = visibleBox(element);
    const shift =
      rect.left < box.left
        ? box.left - rect.left
        : rect.right > box.right
          ? Math.max(box.left - rect.left, box.right - rect.right)
          : 0;
    element.style.setProperty('--ds-tooltip-shift', `${Math.round(shift)}px`);
  }, [open, label]);
  // Opens upward unless the space above is clipped or covered; then it flips below.
  useLayoutEffect(() => {
    const element = bubble.current;
    if (!open || !element || placement !== 'top') return;
    const trigger = element.parentElement?.getBoundingClientRect();
    if (!trigger) return;
    const height = element.offsetHeight + 6;
    const top = trigger.top - height;
    const x = trigger.left + trigger.width / 2;
    const blocked =
      top < visibleTop(element) || coveredAt(element.parentElement!, x, Math.max(0, top + 2));
    setSide(blocked ? 'bottom' : 'top');
  }, [open, label, placement]);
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
        ref={bubble}
        id={id}
        role="tooltip"
        className={`ds-tooltip__bubble ds-tooltip__bubble--${side}`}
        data-open={open ? 'true' : undefined}
      >
        {label}
      </span>
    </span>
  );
}
