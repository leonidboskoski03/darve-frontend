import { useEffect, useRef, useState } from 'react';
import {
  SupportError,
  uncertainSupport,
  type SupportAttempt,
  type SupportClient,
  type SupportMessage,
} from '@/services/support/index';
export function useSupportCommand(
  client: SupportClient,
  onConfirmed: (
    id: string,
    kind: SupportAttempt['kind'],
    sent?: { message: SupportMessage; revision: number },
  ) => void,
  onConflict: () => void,
  onDenied?: () => void,
) {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState<SupportAttempt | null>(null);
  const [failure, setFailure] = useState<{ problem: unknown; contextAdd?: boolean } | null>(null);
  const error = failure?.problem;
  const [notice, setNotice] = useState('');
  const [cooling, setCooling] = useState(false);
  useEffect(() => {
    if (!error) return;
    const delay = client.retryDelay();
    const timer = setTimeout(() => setCooling(false), delay);
    return () => clearTimeout(timer);
  }, [client, error]);
  const send = async (attempt: SupportAttempt) => {
    if (busy || cooling || (held && held !== attempt)) return;
    setBusy(true);
    setHeld(attempt);
    setFailure(null);
    setNotice('');
    try {
      const result = await client.execute(attempt);
      if (client.scope.signal.aborted || !mounted.current) return;
      setHeld(null);
      setNotice(
        {
          create: 'Ticket created.',
          reply: 'Reply recorded.',
          read: 'Read position recorded.',
          context: 'Context change recorded.',
        }[attempt.kind],
      );
      const confirmation = 'confirmation' in result ? result.confirmation : undefined;
      const sent =
        attempt.kind === 'reply' && confirmation && 'messageId' in result && result.messageId
          ? {
              message: {
                id: result.messageId,
                createdAt: confirmation.createdAt,
                sequence: confirmation.sequence,
                author: 'streamer' as const,
                redacted: false,
                body: String(attempt.body.body),
              },
              revision: confirmation.revision,
            }
          : undefined;
      onConfirmed(result.ticketId, attempt.kind, sent);
    } catch (problem) {
      if (client.scope.signal.aborted || !mounted.current) return;
      setFailure({
        problem,
        contextAdd: attempt.kind === 'context' && attempt.body.operation === 'add',
      });
      setCooling(client.retryDelay() > 0);
      if (!uncertainSupport(problem)) {
        setHeld(null);
        if (problem instanceof SupportError && problem.problem.status === 409) onConflict();
        if (problem instanceof SupportError && [403, 404].includes(problem.problem.status ?? 0))
          onDenied?.();
      }
    } finally {
      if (!client.scope.signal.aborted && mounted.current) setBusy(false);
    }
  };
  const run = (prepare: () => SupportAttempt) => {
    if (busy || held || cooling) return;
    try {
      void send(prepare());
    } catch (problem) {
      setFailure({ problem });
      setCooling(client.retryDelay() > 0);
    }
  };
  return {
    run,
    blocked: busy || held !== null || cooling,
    busy,
    held,
    error,
    contextAdd: failure?.contextAdd,
    notice,
    cooling,
    retry: () => {
      if (held) void send(held);
    },
  };
}
