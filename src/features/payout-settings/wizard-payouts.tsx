import { useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { NavigationLink } from '@/design-system/navigation-link';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import { providerName, useReceivingStatus, type Provider, type Reading } from './model';
import { SetupReview } from './setup';

type Setup = { provider: Provider; country: string | null; version: number | null; state: string };

function action(reading: Reading | undefined) {
  const account = reading?.status;
  if (!account) return { kind: 'loading' as const };
  const onboardingRequired = 'onboardingRequired' in account && account.onboardingRequired;
  if (account.state === 'ready' && !onboardingRequired) return { kind: 'connected' as const };
  if (account.state === 'unconfigured') return { kind: 'unavailable' as const };
  if (['not_connected', 'revoked'].includes(account.state)) return { kind: 'start' as const };
  if (['pending', 'restricted', 'unavailable'].includes(account.state) && account.country)
    return { kind: 'resume' as const };
  return { kind: 'manage' as const };
}

/**
 * Setup-wizard payouts step in the founder's layout: one button per provider.
 * Each button starts the real provider setup; anything beyond a plain start or
 * resume is finished in payout settings.
 */
export function WizardPayouts({
  session,
  marks,
  onProviderHandoff,
  onBack,
  onNext,
}: {
  session: CreatorSession;
  marks: Record<Provider, ReactNode>;
  onProviderHandoff: () => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const [client] = useState(() => createReceivingClient(session));
  const queries = {
    stripe: useReceivingStatus(client, 'stripe'),
    paypal: useReceivingStatus(client, 'paypal'),
  };
  const [setup, setSetup] = useState<Setup | null>(null);
  const [open, setOpen] = useState(false);
  const current = setup ? queries[setup.provider] : null;
  const allowed =
    !!current &&
    !current.isError &&
    !current.isFetching &&
    current.data?.status.version === setup?.version &&
    current.data?.status.state === setup?.state;
  const connected = (['stripe', 'paypal'] as const).some(
    (provider) => action(queries[provider].data).kind === 'connected',
  );

  return (
    <>
      <div className="wizard__providers">
        {(['stripe', 'paypal'] as const).map((provider) => {
          const query = queries[provider];
          const name = providerName[provider];
          const next = query.isError ? { kind: 'manage' as const } : action(query.data);
          if (next.kind === 'connected')
            return (
              <button
                key={provider}
                type="button"
                className="wizard__btn wizard__btn--secondary wizard__btn--block is-connected"
                disabled
              >
                {marks[provider]}
                {name} connected
                <Check size={16} aria-hidden="true" />
              </button>
            );
          if (next.kind === 'manage')
            return (
              <NavigationLink
                key={provider}
                className="wizard__btn wizard__btn--secondary wizard__btn--block"
                to="/account/payments"
              >
                {marks[provider]}
                Finish {name} in payout settings
              </NavigationLink>
            );
          return (
            <button
              key={provider}
              type="button"
              className="wizard__btn wizard__btn--secondary wizard__btn--block"
              disabled={next.kind !== 'start' && next.kind !== 'resume'}
              aria-busy={next.kind === 'loading'}
              onClick={() => {
                const account = query.data?.status;
                if (!account) return;
                if (setup?.provider === provider) {
                  setOpen(true);
                  return;
                }
                setSetup({
                  provider,
                  country: next.kind === 'resume' ? account.country : null,
                  version: account.version,
                  state: account.state,
                });
                setOpen(true);
              }}
            >
              {marks[provider]}
              {next.kind === 'unavailable'
                ? `${name} unavailable`
                : next.kind === 'resume'
                  ? `Continue ${name} setup`
                  : `Connect ${name}`}
            </button>
          );
        })}
      </div>
      {setup && current ? (
        <SetupReview
          key={setup.provider}
          client={client}
          flow={setup.provider}
          country={setup.country}
          open={open}
          allowed={allowed}
          closeLabel="Back to setup"
          onClose={(retain) => {
            setOpen(false);
            if (!retain) setSetup(null);
          }}
          recheck={() => current.refetch()}
          onProviderHandoff={onProviderHandoff}
        />
      ) : null}
      <div className="wizard__actions">
        <button type="button" className="wizard__btn wizard__btn--ghost" onClick={onBack}>
          Back
        </button>
        <button
          type="button"
          className={
            connected ? 'wizard__btn wizard__btn--primary' : 'wizard__btn wizard__btn--quiet'
          }
          onClick={onNext}
        >
          {connected ? 'Continue' : 'Skip for now'}
        </button>
      </div>
    </>
  );
}
