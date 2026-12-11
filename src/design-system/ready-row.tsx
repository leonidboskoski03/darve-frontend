import type { ReactNode } from 'react';
import { ChevronRight, CircleCheck, type LucideIcon } from 'lucide-react';
import { NavigationLink } from './navigation-link';
import './ready-row.css';

/** One readiness check: done, needs action, still checking, or unknown (couldn't be read). */
export type ReadyState = 'ready' | 'todo' | 'checking' | 'unknown';

/** A row of a "Am I ready to start?" checklist. The parent renders the surrounding `<ul>`. */
export function ReadyRow({
  icon: Icon,
  title,
  detail,
  state,
  action,
}: {
  icon: LucideIcon;
  title: string;
  detail: ReactNode;
  state: ReadyState;
  action?: { to: string; label: string };
}) {
  return (
    <li className="ds-ready-row" data-state={state}>
      <span className="ds-ready-row__icon" aria-hidden="true">
        <Icon size={16} />
      </span>
      <span className="ds-ready-row__text">
        <strong>{title}</strong>
        <small>{detail}</small>
      </span>
      {state === 'ready' ? (
        <CircleCheck className="ds-ready-row__ok" size={17} aria-label="Ready" role="img" />
      ) : state === 'checking' ? (
        <span className="ds-ready-row__spin" role="img" aria-label="Checking" />
      ) : action ? (
        <NavigationLink to={action.to} className="ds-ready-row__action">
          {action.label}
          <ChevronRight size={14} aria-hidden="true" />
        </NavigationLink>
      ) : null}
    </li>
  );
}
