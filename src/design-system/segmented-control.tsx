import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';

export type SegmentOption<T extends string> = { value: T; label: string; disabled?: boolean };

type SegmentedControlProps<T extends string> = {
  /** Accessible name of the group, e.g. "Preview moment". */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
  /** Stretch the segments to the full width of the container. */
  block?: boolean;
};

/**
 * One choice out of a few, shown side by side with a highlight that slides to the
 * selected option. Every option stays a pressed/unpressed button, so the Tab order and
 * accessible names match the plain button groups it replaces; arrow keys also move.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
  block = false,
}: SegmentedControlProps<T>) {
  const group = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; width: number } | null>(null);
  const index = options.findIndex((option) => option.value === value);

  useLayoutEffect(() => {
    const root = group.current;
    if (!root) return;
    const measure = () => {
      const active = root.querySelector<HTMLElement>('[aria-pressed="true"]');
      setThumb(active ? { x: active.offsetLeft, width: active.offsetWidth } : null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [index, options.length]);

  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    const enabled = options.filter((option) => !option.disabled);
    if (!enabled.length) return;
    event.preventDefault();
    const at = enabled.findIndex((option) => option.value === value);
    const next = enabled[(at + step + enabled.length) % enabled.length]!;
    onChange(next.value);
    group.current
      ?.querySelector<HTMLElement>(`[data-segment="${CSS.escape(next.value)}"]`)
      ?.focus();
  };

  return (
    <div
      ref={group}
      role="group"
      aria-label={label}
      className={
        'ds-segment' +
        (block ? ' ds-segment--block' : '') +
        (thumb ? ' ds-segment--thumb' : '') +
        (className ? ' ' + className : '')
      }
      onKeyDown={move}
    >
      {thumb ? (
        <span
          className="ds-segment__thumb"
          aria-hidden="true"
          style={{ transform: `translateX(${thumb.x}px)`, width: thumb.width }}
        />
      ) : null}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="ds-segment__btn"
          data-segment={option.value}
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
