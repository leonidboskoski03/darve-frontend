import { Brand } from './brand';
import './connection-loading.css';

/**
 * Branded Suspense fallback while creator session/authority loads. `cover` lays it over
 * the whole window, so a sequence of steps that each show it (a sign-in return passing
 * through several routes) reads as one unbroken screen.
 */
export function ConnectionLoading({
  label = 'Checking connection…',
  cover = false,
}: {
  label?: string;
  cover?: boolean;
}) {
  return (
    <div
      className={
        cover ? 'ds-connection-loading ds-connection-loading--cover' : 'ds-connection-loading'
      }
      role="status"
      aria-live="polite"
    >
      <Brand wordmark />
      <span className="ds-connection-loading__spinner" aria-hidden="true" />
      <span className="ds-connection-loading__label">{label}</span>
    </div>
  );
}
