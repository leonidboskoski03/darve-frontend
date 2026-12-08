import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand';

type BadgeProps = {
  children: ReactNode;
  tone?: BadgeTone;
  /** A small leading icon that repeats the meaning of the words (never replaces them). */
  icon?: LucideIcon | undefined;
  /** A coloured dot before the words, for live or attention states. */
  dot?: boolean;
  size?: 'sm' | 'md';
  className?: string;
};

/**
 * One look for short state and category labels: Owned, Premium, Hidden, Completed,
 * ticket status. The visible words carry the meaning; colour and icon only support them.
 * This is not a live announcement region.
 */
export function Badge({
  children,
  tone = 'neutral',
  icon: Icon,
  dot = false,
  size = 'md',
  className,
}: BadgeProps) {
  return (
    <span
      className={
        `ds-badge ds-badge--${tone}` +
        (size === 'sm' ? ' ds-badge--sm' : '') +
        (className ? ' ' + className : '')
      }
    >
      {dot ? <span className="ds-badge__dot" aria-hidden="true" /> : null}
      {Icon ? (
        <Icon className="ds-badge__icon" size={size === 'sm' ? 12 : 14} aria-hidden="true" />
      ) : null}
      {children}
    </span>
  );
}
