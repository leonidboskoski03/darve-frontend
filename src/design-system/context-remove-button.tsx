import { useState } from 'react';
import { Button } from './button';
import { TextField } from './text-field';

export function ContextRemoveButton({
  label,
  disabled,
  onRemove,
}: {
  label: string;
  disabled: boolean;
  onRemove: (reason: string) => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  return (
    <>
      <Button
        tone="quiet"
        disabled={disabled}
        aria-expanded={reason !== null}
        aria-label={'Remove ' + label}
        onClick={() => setReason(reason === null ? 'Remove linked context' : null)}
      >
        Remove
      </Button>
      {reason !== null ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled || !reason.trim()) return;
            onRemove(reason.trim());
            setReason(null);
          }}
        >
          <TextField
            label="Reason for removal"
            required
            maxLength={2000}
            disabled={disabled}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Button type="submit" tone="secondary" disabled={disabled || !reason.trim()}>
            Confirm removal
          </Button>
          <Button tone="quiet" onClick={() => setReason(null)}>
            Cancel
          </Button>
        </form>
      ) : null}
    </>
  );
}
