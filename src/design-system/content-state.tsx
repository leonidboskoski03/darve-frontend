import type { ReactNode } from 'react';
import { CircleAlert, CircleHelp, Inbox, type LucideIcon } from 'lucide-react';

type ContentStateProps = {
  kind: 'empty' | 'unavailable' | 'error';
  title: string;
  children: ReactNode;
  action?: ReactNode;
  /** A picture of what is missing (e.g. a palette for "No colours"). Defaults by kind. */
  icon?: LucideIcon;
  /** Smaller padding and icon, for empty lists inside a panel. */
  compact?: boolean;
  /** Heading level that fits the page outline; defaults to 3. */
  level?: 2 | 3 | 4;
};
const icons = { empty: Inbox, unavailable: CircleHelp, error: CircleAlert };

/** Feature owners choose recovery actions and announce async changes deliberately. */
export function ContentState({
  kind,
  title,
  children,
  action,
  icon,
  compact = false,
  level = 3,
}: ContentStateProps) {
  const Icon = icon ?? icons[kind];
  const Heading = `h${level}` as const;
  return (
    <div
      className={`ds-content-state ds-content-state--${kind}${compact ? ' ds-content-state--compact' : ''}`}
    >
      <span className="ds-content-state__icon" aria-hidden="true">
        <Icon size={compact ? 20 : 24} />
      </span>
      <Heading>{title}</Heading>
      <div className="ds-content-state__body">{children}</div>
      {action ? <div className="ds-content-state__action">{action}</div> : null}
    </div>
  );
}
