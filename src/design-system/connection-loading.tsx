import { Brand } from './brand';
import './connection-loading.css';

/** Branded Suspense fallback while creator session/authority loads. */
export function ConnectionLoading() {
  return (
    <div className="ds-connection-loading" role="status" aria-live="polite">
      <Brand wordmark />
      <span className="ds-connection-loading__spinner" aria-hidden="true" />
      <span className="ds-connection-loading__label">Checking connection…</span>
    </div>
  );
}
