import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CreatorAccessError, type CreatorAccessClient } from '@/services/creator-access/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { AccessError } from './error-message';

/**
 * Setup-wizard terms step in the founder's layout: one checkbox and Continue.
 * Continue records acceptance of the exact server document before moving on.
 */
export function WizardTerms({
  client,
  session,
  snapshot,
  onBack,
  onContinue,
}: {
  client: CreatorAccessClient;
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  onBack: () => void;
  onContinue: () => void;
}) {
  const status = snapshot.user?.termsStatus;
  const terms = useQuery({
    queryKey: snapshot.scope.key(['creator-terms']),
    queryFn: ({ signal }) => client.terms(signal),
    retry: false,
    enabled: status?.status !== 'unconfigured',
  });
  const document = terms.data;
  const accepted =
    status?.status === 'accepted' &&
    status.requiredVersion === document?.version &&
    status.documentId === document?.documentId &&
    status.contentHash === document?.contentHash;
  const [checked, setChecked] = useState(false);
  const acceptance = useMutation({
    mutationFn: () =>
      client.acceptTerms({
        documentId: document!.documentId,
        version: document!.version,
        contentHash: document!.contentHash,
        accepted: true,
      }),
    retry: false,
    onSuccess: async () => {
      await session.recheck();
      if (!snapshot.scope.signal.aborted) onContinue();
    },
    onError: (error) => {
      setChecked(false);
      if (error instanceof CreatorAccessError && error.problem.status === 409) void terms.refetch();
    },
  });
  const unavailable = status?.status === 'unconfigured' || terms.isError;
  const ready = Boolean(document) && !terms.isFetching && !unavailable;

  return (
    <>
      <div className="wizard__panel">
        <p>
          <strong>Generally allowed:</strong> good-faith gameplay or performance challenges that fit
          your stream and follow Twitch, Kick, YouTube, and Darve rules.
        </p>
        <p>
          <strong>Not allowed:</strong> anything illegal, harmful, harassing, or that breaks Twitch,
          Kick, YouTube, Stripe, or Darve policies. The full Terms spell this out.
        </p>
      </div>
      <a className="wizard__terms-link" href="/terms" target="_blank" rel="noreferrer">
        <span>
          <strong>Terms of Service</strong>
          <small>
            {document ? `Version ${document.version}. ` : ''}Opens in a new tab. Read at your own
            pace.
          </small>
        </span>
        <span aria-hidden="true">↗</span>
      </a>
      <div className="wizard__footer">
        {status?.status === 'unconfigured' ? (
          <p className="wizard__overlay-status" role="status">
            Account terms are unavailable in this environment.
          </p>
        ) : terms.isError ? (
          <div className="wizard__overlay-status" role="alert">
            <AccessError error={terms.error} />
            <button
              type="button"
              className="wizard__btn wizard__btn--ghost"
              onClick={() => void terms.refetch()}
            >
              Check terms again
            </button>
          </div>
        ) : null}
        <label className="wizard__check">
          <input
            type="checkbox"
            checked={accepted || checked}
            disabled={accepted || !ready || acceptance.isPending}
            onChange={(event) => setChecked(event.target.checked)}
          />
          <span>
            I&apos;ve read the Terms of Service and understand which challenges I can run on Darve.
          </span>
        </label>
        <AccessError error={acceptance.error} />
        <div className="wizard__actions">
          <button type="button" className="wizard__btn wizard__btn--ghost" onClick={onBack}>
            Back
          </button>
          <button
            type="button"
            className="wizard__btn wizard__btn--primary"
            disabled={!accepted && (!checked || !ready || acceptance.isPending)}
            aria-busy={acceptance.isPending}
            onClick={() => (accepted ? onContinue() : acceptance.mutate())}
          >
            Continue
          </button>
        </div>
      </div>
    </>
  );
}
