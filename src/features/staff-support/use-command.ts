import { useEffect, useRef, useState } from 'react';
import {
  StaffSupportError,
  staffSupportUncertain,
  type StaffAttempt,
  type StaffSupportClient,
  type StaffMessage,
} from '@/services/staff-support/index';
export function useStaffCommand(
  client: StaffSupportClient,
  onConfirmed: (id: string | null, sent?: { message: StaffMessage; revision: number }) => void,
  onConflict: () => void,
) {
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const [held, setHeld] = useState<StaffAttempt | null>(null),
    [busy, setBusy] = useState(false),
    [failure, setFailure] = useState<{ problem: unknown; contextAdd?: boolean } | null>(null),
    [notice, setNotice] = useState(''),
    [cooling, setCooling] = useState(false);
  const error = failure?.problem;
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setCooling(false), client.retryDelay());
    return () => clearTimeout(timer);
  }, [client, error]);
  const execute = async (attempt: StaffAttempt) => {
    if (busy || cooling || (held && held !== attempt)) return;
    setHeld(attempt);
    setBusy(true);
    setFailure(null);
    setNotice('');
    try {
      let sent: { message: StaffMessage; revision: number } | undefined;
      const id = await client.execute(attempt, (message, revision) => {
        sent = { message, revision };
      });
      if (!alive.current || client.scope.signal.aborted) return;
      setHeld(null);
      setNotice('The server recorded this request. Current information is being refreshed.');
      onConfirmed(id, sent);
    } catch (problem) {
      if (!alive.current || client.scope.signal.aborted) return;
      setFailure({
        problem,
        contextAdd: attempt.kind === 'context' && attempt.body.operation === 'add',
      });
      setCooling(client.retryDelay() > 0);
      if (!staffSupportUncertain(problem)) {
        setHeld(null);
        if (
          problem instanceof StaffSupportError &&
          [403, 404, 409].includes(problem.problem.status ?? 0)
        )
          onConflict();
      }
    } finally {
      if (alive.current && !client.scope.signal.aborted) setBusy(false);
    }
  };
  return {
    busy,
    blocked: busy || held !== null || cooling,
    error,
    contextAdd: failure?.contextAdd,
    notice,
    held,
    cooling,
    run: (prepare: () => StaffAttempt) => {
      if (busy || held || cooling) return;
      try {
        void execute(prepare());
      } catch (problem) {
        setFailure({ problem });
      }
    },
    retry: () => {
      if (held) void execute(held);
    },
  };
}
