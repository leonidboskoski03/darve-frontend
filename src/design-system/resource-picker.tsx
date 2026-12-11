import { useId } from 'react';
import { Button } from './button';
import { supportContextLabel, type SupportContextKind } from '@/shared/support-context-label';

export function ResourcePicker({
  label = 'Resource',
  items,
  contextKind,
  loading,
  fetching,
  error,
  hasMore,
  onMore,
  onRetry,
  excluded = [],
  value,
  onChange,
  disabled,
}: {
  /** Visible field name; defaults to the generic staff wording. */
  label?: string;
  items: { id: string; label: string; occurredAt: string }[];
  contextKind?: SupportContextKind;
  loading: boolean;
  fetching: boolean;
  error: boolean;
  hasMore: boolean;
  onMore: () => void;
  onRetry: () => void;
  excluded?: string[];
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
}) {
  const field = useId();
  const available = new Map(
    items.filter((item) => !excluded.includes(item.id)).map((item) => [item.id, item]),
  );
  return (
    <>
      <div className="ds-field">
        <label className="ds-field__label" htmlFor={field}>
          {label}
        </label>
        <select
          id={field}
          className="ds-input"
          value={available.has(value) ? value : ''}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled || !available.size}
        >
          <option value="">Choose a resource</option>
          {[...available.values()].map((item) => (
            <option key={item.id} value={item.id}>
              {contextKind ? supportContextLabel({ ...item, kind: contextKind }) : item.label}
            </option>
          ))}
        </select>
      </div>
      {loading ? <p role="status">Loading available resources…</p> : null}
      {error ? (
        <div>
          <p role="alert">Resources couldn’t be loaded.</p>
          <Button tone="quiet" disabled={disabled || fetching} onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : null}
      {!error && !loading && !available.size && !hasMore ? (
        <p>No available resources of this type.</p>
      ) : null}
      {hasMore ? (
        <Button tone="quiet" disabled={disabled || fetching} onClick={onMore}>
          Show older resources
        </Button>
      ) : null}
    </>
  );
}
