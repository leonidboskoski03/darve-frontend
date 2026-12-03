import { useState } from 'react';
import { Button } from '@/design-system/button';
import { useResourceOptions } from '@/services/server-state/index';
import { ResourcePicker } from '@/design-system/resource-picker';
import { TextField } from '@/design-system/text-field';
import type { StaffSupportClient, StaffTicket } from '@/services/staff-support/index';
import type { useStaffCommand } from './use-command';

export function StaffContextPicker({
  client,
  ticket,
  command,
}: {
  client: StaffSupportClient;
  ticket: StaffTicket;
  command: ReturnType<typeof useStaffCommand>;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<StaffTicket['contexts'][number]['kind']>('challenge');
  const [id, setId] = useState('');
  const [reason, setReason] = useState('');
  const options = useResourceOptions(
    client.scope.key(['staff-support', 'context-options', ticket.id, kind]),
    (offset, signal) => client.contextOptions(ticket.id, kind, offset, signal),
    open,
  );
  return open ? (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        command.run(() => client.prepareContext(ticket, { kind, id }, reason));
      }}
    >
      <label className="ds-field">
        <span className="ds-field__label">Context type</span>
        <select
          className="ds-input"
          value={kind}
          disabled={command.blocked}
          onChange={(event) => {
            setKind(event.target.value as typeof kind);
            setId('');
          }}
        >
          <option value="challenge">Challenge</option>
          <option value="round">Collection round</option>
          <option value="broadcast">Broadcast</option>
        </select>
      </label>
      <ResourcePicker
        key={kind}
        contextKind={kind}
        {...options}
        excluded={ticket.contexts.filter((item) => item.kind === kind).map((item) => item.id)}
        value={id}
        onChange={setId}
        disabled={command.blocked}
      />
      <TextField
        label="Reason for linking"
        value={reason}
        required
        maxLength={2000}
        disabled={command.blocked}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="staff-work-toolbar">
        <Button type="submit" disabled={command.blocked || !id || !reason.trim()}>
          Link context
        </Button>
        <Button
          tone="quiet"
          disabled={command.blocked}
          onClick={() => {
            setOpen(false);
            setId('');
            setReason('');
          }}
        >
          Cancel linking
        </Button>
      </div>
    </form>
  ) : (
    <Button tone="secondary" disabled={command.blocked} onClick={() => setOpen(true)}>
      Add related context
    </Button>
  );
}
