import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertCircle,
  CloudOff,
  RadioTower,
  RefreshCw,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/design-system/button';
import { Checkbox } from '@/design-system/checkbox';
import { moneyDisplay } from '@/design-system/money-display';
import { ProviderMark } from '@/design-system/provider-mark';
import { Dialog } from '@/design-system/dialog';
import {
  declarationUncertain,
  reportingMessage,
  ReportingError,
  type ReportingClient,
  type DeclarationAttempt,
  type Declaration,
  type ChallengeDto,
} from '@/services/reporting/index';
import { localTime } from '@/shared/creator-time';
import './challenge.css';
const providerName = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick' } as const;

/** What the streamer confirms; a continued stream is named as such. */
function consentText(continued: boolean) {
  return continued
    ? 'I did this challenge live, on the stream it continued to.'
    : 'I did this challenge live, on the stream it was picked on.';
}

/** The server refused because the challenge's stream is not live. */
function streamProblem(error: unknown) {
  return error instanceof ReportingError && error.problem.code === 'CONTEXT_CHANGED';
}

function Notice({
  icon: Icon,
  title,
  children,
  role,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  role: 'alert' | 'status';
}) {
  return (
    <div className="cd-notice" role={role}>
      <span className="cd-notice__icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <div>
        <p className="cd-notice__title">{title}</p>
        <p className="cd-notice__body">{children}</p>
      </div>
    </div>
  );
}

export function DeclarationDialog({
  client,
  challenge,
  current,
  attempt,
  available,
  onDismiss,
  onReconcile,
  onSuccess,
}: {
  client: ReportingClient;
  challenge: ChallengeDto;
  current: ChallengeDto | undefined;
  attempt: DeclarationAttempt;
  available: boolean;
  onDismiss: () => void;
  onReconcile: () => Promise<unknown>;
  onSuccess: (value: Declaration) => void;
}) {
  const [confirmed, setConfirmed] = useState(false),
    [denied, setDenied] = useState(false),
    [done, setDone] = useState<Declaration | null>(null);
  const mutation = useMutation({
    mutationFn: () => client.declare(attempt),
    retry: false,
    onSuccess: setDone,
    onError: async (error) => {
      if (!declarationUncertain(error)) {
        setDenied(true);
        await onReconcile();
      }
    },
  });
  const uncertain = mutation.isError && declarationUncertain(mutation.error),
    locked = mutation.isPending || uncertain;
  const changed =
    !available ||
    !current ||
    current.terms.version !== attempt.input.termsVersion ||
    current.performance.revision !== attempt.input.expectedVersion ||
    current.contentAvailability !== 'available' ||
    current.funding.state !== 'funded' ||
    (current.performanceAuthority?.revision ?? 0) !== attempt.authorityRevision ||
    (current.performanceAuthority?.broadcastId ?? current.stream.broadcastId) !==
      attempt.broadcastId;
  const provider = providerName[attempt.provider];
  const raised = moneyDisplay(challenge.funding.eligibleGross, challenge.terms.goal.currency);
  return (
    <Dialog
      open
      title={done ? 'Marked as completed' : 'Mark as completed?'}
      description={
        done
          ? 'Nice work. This challenge now shows as completed.'
          : 'Only confirm once you have done this challenge live on stream.'
      }
      className="cd-declare"
      onDismiss={() => {
        if (done) onSuccess(done);
        else if (!locked) onDismiss();
      }}
    >
      {done ? (
        <div className="cd-declare__done">
          <span className="cd-declare__burst" aria-hidden="true">
            <Trophy size={34} />
          </span>
          <p className="cd-declare__title">{challenge.terms.text}</p>
          <p className="cd-declare__meta">
            <span>{raised} raised</span>
            <span>Completed {localTime(done.declaredAt)}</span>
          </p>
          <div className="cd-declare__actions cd-declare__actions--center">
            <Button onClick={() => onSuccess(done)}>Done</Button>
          </div>
        </div>
      ) : (
        <>
          <div className="cd-declare__card" data-busy={mutation.isPending || undefined}>
            <span className="cd-declare__icon" aria-hidden="true">
              <Trophy size={22} />
            </span>
            <div>
              <p className="cd-declare__title">
                {available ? challenge.terms.text : 'Challenge content is currently unavailable.'}
              </p>
              <p className="cd-declare__meta">
                <span>
                  <ProviderMark provider={attempt.provider} size={13} />
                  {provider}
                </span>
                <span>{raised} raised</span>
              </p>
            </div>
            {mutation.isPending ? (
              <span className="cd-declare__progress" aria-hidden="true" />
            ) : null}
          </div>
          <Checkbox
            card
            className="cd-declare__consent"
            checked={confirmed}
            disabled={locked || denied}
            onChange={setConfirmed}
          >
            {consentText(Boolean(attempt.continuationId))}
          </Checkbox>
          {mutation.error ? (
            <Notice
              role="alert"
              icon={streamProblem(mutation.error) ? RadioTower : AlertCircle}
              title={
                streamProblem(mutation.error)
                  ? 'You’re not live on this stream'
                  : 'Couldn’t mark it as completed'
              }
            >
              {reportingMessage(mutation.error)}
            </Notice>
          ) : null}
          {changed && !uncertain && (
            <Notice role="alert" icon={RefreshCw} title="This challenge just changed">
              Close this, refresh the page and try again.
            </Notice>
          )}
          {uncertain && (
            <Notice role="status" icon={CloudOff} title="Not sure it was saved">
              Keep this open and press Try again — it won’t be counted twice.
            </Notice>
          )}
          <div className="cd-declare__actions">
            <Button tone="secondary" disabled={locked} onClick={onDismiss}>
              Cancel
            </Button>
            {!denied && (
              <Button
                busy={mutation.isPending}
                disabled={!confirmed || (!uncertain && changed)}
                onClick={() => mutation.mutate()}
              >
                {mutation.isPending
                  ? 'Marking as completed…'
                  : uncertain
                    ? 'Try again'
                    : 'Mark as completed'}
              </Button>
            )}
          </div>
          <p className="cd-hidden" role="status">
            {mutation.isPending ? 'Saving your completion…' : ''}
          </p>
        </>
      )}
    </Dialog>
  );
}
