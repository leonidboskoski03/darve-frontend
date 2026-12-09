import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, Trophy } from 'lucide-react';
import { Button } from '@/design-system/button';
import { moneyDisplay } from '@/design-system/money-display';
import { ProviderMark } from '@/design-system/provider-mark';
import { Dialog } from '@/design-system/dialog';
import {
  declarationUncertain,
  type ReportingClient,
  type DeclarationAttempt,
  type Declaration,
  type ChallengeDto,
} from '@/services/reporting/index';
import { ReportProblem } from './common';
import './challenge.css';
const providerName = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick' } as const;

/** What the streamer confirms; a continued stream is named as such. */
function consentText(continued: boolean) {
  return continued
    ? 'I did this challenge live, on the stream it continued to.'
    : 'I did this challenge live, on the stream it was picked on.';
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
    [denied, setDenied] = useState(false);
  const mutation = useMutation({
    mutationFn: () => client.declare(attempt),
    retry: false,
    onSuccess,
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
      title="Mark as completed?"
      description="Only confirm once you have done this challenge live on stream."
      className="cd-declare"
      onDismiss={() => {
        if (!locked) onDismiss();
      }}
    >
      <div className="cd-declare__card">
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
      </div>
      <label className="cd-declare__consent">
        <input
          type="checkbox"
          checked={confirmed}
          disabled={locked || denied}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        <span>{consentText(Boolean(attempt.continuationId))}</span>
      </label>
      <ReportProblem error={mutation.error} />
      {changed && !uncertain && (
        <p role="alert" className="cd-declare__note">
          This challenge just changed. Close this, refresh the page and try again.
        </p>
      )}
      {uncertain && (
        <p role="status" className="cd-declare__note">
          We couldn’t confirm it was saved. Keep this open and press Try again — it won’t be counted
          twice.
        </p>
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
            <Check size={17} aria-hidden="true" />
            {uncertain ? 'Try again' : 'Mark as completed'}
          </Button>
        )}
      </div>
    </Dialog>
  );
}
