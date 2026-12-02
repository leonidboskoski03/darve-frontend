import { creatorTime } from '@/shared/creator-time';
import { useEffect, useRef, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Check, ExternalLink } from 'lucide-react';
import { Button } from '@/design-system/button';
import { controlStyles } from '@/design-system/control-styles';
import { Dialog } from '@/design-system/dialog';
import { PageIntro } from '@/design-system/page-intro';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import {
  flowProvider,
  providerDashboard,
  providerName,
  receivingMessage,
  statusText,
  useExpired,
  useReceivingStatus,
  type Client,
  type Flow,
  type Provider,
  type Reading,
  type Receiving,
} from './model';
import { SetupReview } from './setup';
import './workspace.css';

type Setup = {
  flow: Flow;
  country: string | null;
  version: number | null;
  state: Receiving['data']['state'];
};
type Target = { version: number; country: string | null; reconcile: boolean };

function ProviderMark({ provider }: { provider: Provider }) {
  return (
    <span className={'payout-mark payout-mark--' + provider} aria-hidden="true">
      {provider === 'stripe' ? (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 7.667 0 4.764 2.372 4.764 6.248c0 4.108 2.756 5.75 7.23 7.414 2.427.917 3.245 1.563 3.245 2.558 0 .978-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C6.417 22.93 9.435 24 12.99 24c4.719 0 8.03-2.355 8.03-6.386 0-4.035-2.48-5.696-7.044-8.464z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
          <path d="M7.076 21.337H2.47a.641.641 0 0 1-.633-.74L4.944.901C5.026.382 5.474 0 5.998 0h7.46c2.57 0 4.578.543 5.69 1.81 1.01 1.15 1.304 2.42 1.012 4.287-.023.143-.047.288-.077.437-.983 5.05-4.349 6.797-8.647 6.797h-2.19c-.524 0-.968.382-1.05.9l-1.12 7.106zm14.146-14.42a3.35 3.35 0 0 0-.607-.541c-.013.076-.026.175-.041.254-.93 4.778-4.005 7.201-9.138 7.201h-2.19a.563.563 0 0 0-.556.479l-1.187 7.527h-.506l-.24 1.516a.56.56 0 0 0 .554.647h3.882c.46 0 .85-.334.922-.788.06-.311.76-4.825.76-4.825a.932.932 0 0 1 .922-.788h.58c3.76 0 6.705-1.528 7.565-5.946.36-1.847.174-3.388-.777-4.471z" />
        </svg>
      )}
    </span>
  );
}

function ProviderCard({
  provider,
  query,
  client,
  setupHeld,
  holderName,
  onSetup,
}: {
  provider: Provider;
  query: UseQueryResult<Reading>;
  client: Client;
  setupHeld: boolean;
  /** Darve profile name until provider legal-name fields exist. */
  holderName: string;
  onSetup: (setup: Setup) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [target, setTarget] = useState<Target | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const expired = useExpired(query.data?.deadline ?? null);
  const name = providerName[provider];
  const account = query.isError || query.isFetching || busy ? null : query.data?.status;
  const verificationExpired =
    expired && (account?.state === 'ready' || account?.state === 'unavailable');
  const onboardingRequired =
    provider === 'stripe' &&
    account &&
    'onboardingRequired' in account &&
    account.onboardingRequired;
  const state = verificationExpired || onboardingRequired ? 'connected' : account?.state;
  const [label, details] =
    state === 'connected'
      ? [
          'Connected',
          onboardingRequired
            ? 'Finish setup in Stripe to receive payments.'
            : 'Receiving confirmation expired. Status refreshes automatically.',
        ]
      : state
        ? statusText[state]
        : query.isError
          ? ['Status unavailable', 'Check current status to reconnect to the account service.']
          : ['Checking status', 'Reading current account information from Darve.'];
  const startable = account && ['not_connected', 'revoked'].includes(account.state);
  const resumable =
    account &&
    ['pending', 'restricted', 'unavailable'].includes(account.state) &&
    !!account.country;
  const canDisconnect =
    account &&
    !['unconfigured', 'not_connected', 'revoked'].includes(account.state) &&
    account.version !== null;
  const canStartOver =
    provider === 'stripe'
      ? account?.state === 'reconciliation_required'
      : account?.state === 'pending';
  const reviewed =
    !!target &&
    !!canDisconnect &&
    account.version === target.version &&
    account.country === target.country;

  async function disconnect() {
    if (busy || !target || !reviewed || !confirmed) return;
    setBusy(true);
    setNotice('');
    setProblem('');
    try {
      if (provider === 'stripe') await client.revokeStripe(target.version, target.reconcile);
      else await client.revokePayPal(target.version, target.reconcile);
      if (!client.scope.signal.aborted)
        setNotice(
          target.reconcile
            ? 'Setup check completed. Check the status above before starting a new setup.'
            : 'Disconnect request completed. Check the status above.',
        );
    } catch (error) {
      if (!client.scope.signal.aborted) setProblem(receivingMessage(error));
    } finally {
      if (!client.scope.signal.aborted) {
        await query.refetch();
        setTarget(null);
        setBusy(false);
      }
    }
  }
  function openSetup(flow: Flow) {
    if (!account || setupHeld || (!startable && !resumable)) return;
    onSetup({
      flow,
      country: resumable ? account.country : null,
      version: account.version,
      state: account.state,
    });
  }

  const connected =
    !!account && !['not_connected', 'unconfigured', 'revoked'].includes(account.state);

  return (
    <section className="payout-provider" aria-labelledby={'payout-' + provider}>
      <header className="payout-provider-heading">
        <ProviderMark provider={provider} />
        <h2 id={'payout-' + provider}>{name}</h2>
        {state === 'ready' ? (
          <p className="payout-ready">
            <Check size={15} aria-hidden="true" />
            {label}
          </p>
        ) : (
          <span className="payout-state" data-state={state}>
            {label}
          </span>
        )}
      </header>
      {connected ? (
        <>
          <p className="payout-account-name">{holderName}</p>
          {state === 'ready' ? null : (
            <p className="payout-summary" role="status">
              {details}
            </p>
          )}
          <dl className="payout-capabilities">
            <div className="payout-capability">
              <dt>Account</dt>
              <dd data-mono="true">{account.accountLabel ?? 'Pending provider id'}</dd>
            </div>
            <div className="payout-capability">
              <dt>Country</dt>
              <dd>{account.country ?? '—'}</dd>
            </div>
            <div className="payout-capability">
              <dt>Currencies</dt>
              <dd>
                {!expired && account.currencies.length ? account.currencies.join(' · ') : '—'}
              </dd>
            </div>
            {account.observedAt ? (
              <div className="payout-capability">
                <dt>Last checked</dt>
                <dd>{creatorTime(account.observedAt)}</dd>
              </div>
            ) : null}
          </dl>
          <div className="payout-account-actions">
            <a
              className={controlStyles('secondary')}
              href={providerDashboard[provider]}
              target="_blank"
              rel="noopener noreferrer"
            >
              Open {name}
              <ExternalLink size={15} aria-hidden="true" />
            </a>
            {canDisconnect ? (
              <button
                type="button"
                className="payout-disconnect"
                onClick={() => {
                  if (account.version == null) return;
                  setConfirmed(false);
                  setTarget({
                    version: account.version,
                    country: account.country,
                    reconcile: canStartOver,
                  });
                }}
              >
                {canStartOver ? 'Start over' : 'Disconnect'}
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <p className="payout-summary" role="status">
          {details}
        </p>
      )}
      {problem ? (
        <p className="payout-feedback" role="alert">
          {problem}
        </p>
      ) : null}
      {notice ? (
        <p className="payout-feedback" role="status">
          {notice}
        </p>
      ) : null}
      {(startable || resumable) && !setupHeld ? (
        <div className="payout-actions">
          {provider === 'stripe' ? (
            <>
              {!onboardingRequired && (
                <Button onClick={() => openSetup('stripeExisting')}>Connect existing Stripe</Button>
              )}
              <Button tone="secondary" onClick={() => openSetup('stripe')}>
                {startable ? 'Set up a Stripe test account' : 'Continue Stripe onboarding'}
              </Button>
            </>
          ) : (
            <Button onClick={() => openSetup('paypal')}>
              {startable ? 'Connect PayPal' : 'Continue PayPal setup'}
            </Button>
          )}
        </div>
      ) : null}
      {!connected && canDisconnect ? (
        <button
          type="button"
          className="payout-disconnect"
          onClick={() => {
            if (!account || account.version == null) return;
            setConfirmed(false);
            setTarget({
              version: account.version,
              country: account.country,
              reconcile: canStartOver,
            });
          }}
        >
          {canStartOver ? 'Start over' : 'Disconnect'}
        </button>
      ) : null}
      {target ? (
        <Dialog
          open
          title={(target.reconcile ? 'Start over with ' : 'Disconnect ') + name}
          description={
            target.reconcile
              ? 'Darve will check the setup with the provider. If the provider confirms the account, Darve will finish connecting it. Otherwise, an unbound setup can be closed so you can start again.'
              : 'Darve will stop using this connection for receiving. Review the connection before you confirm.'
          }
          onDismiss={() => {
            if (!busy) setTarget(null);
          }}
        >
          <div className="payout-review">
            <p>Account country {target.country ?? 'unavailable'}</p>
            {!reviewed && !busy ? (
              <p role="status">The account changed. Close this review and check current status.</p>
            ) : null}
            <label className="payout-check">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy || !reviewed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />{' '}
              <span>
                {target.reconcile
                  ? 'I want Darve to check this setup before starting over.'
                  : 'I want to disconnect this receiving account.'}
              </span>
            </label>
            <div className="payout-actions">
              <Button
                tone="danger"
                busy={busy}
                disabled={!reviewed || !confirmed}
                onClick={() => void disconnect()}
              >
                {target.reconcile ? 'Check setup' : 'Confirm disconnect'}
              </Button>
              <Button tone="quiet" disabled={busy} onClick={() => setTarget(null)}>
                {target.reconcile ? 'Cancel' : 'Keep account'}
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

export function PayoutSettings({
  session,
  displayName,
}: {
  session: CreatorSession;
  displayName?: string | null;
}) {
  const [client] = useState(() => createReceivingClient(session));
  const [setup, setSetup] = useState<Setup | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const holderName = displayName?.trim() || 'Creator';
  const stripe = useReceivingStatus(client, 'stripe');
  const paypal = useReceivingStatus(client, 'paypal');
  const stripeDeadline = stripe.data?.deadline ?? null;
  const paypalDeadline = paypal.data?.deadline ?? null;
  const stripeExpired = useExpired(stripeDeadline);
  const paypalExpired = useExpired(paypalDeadline);
  const stripeVerification = stripe.data?.status.validUntil;
  const paypalVerification = paypal.data?.status.validUntil;
  const refreshAttempt = useRef<Partial<Record<Provider, string>>>({});
  const refreshing = useRef(false);
  const { refetch: refetchStripe } = stripe;
  const { refetch: refetchPayPal } = paypal;
  useEffect(() => {
    if (setup) return;
    const refresh = async () => {
      if (document.hidden || client.scope.signal.aborted || refreshing.current) return;
      refreshing.current = true;
      try {
        for (const [provider, expired, verification, verify, refetch] of [
          ['stripe', stripeExpired, stripeVerification, client.refreshStripe, refetchStripe],
          ['paypal', paypalExpired, paypalVerification, client.refreshPayPal, refetchPayPal],
        ] as const) {
          if (!expired || !verification || refreshAttempt.current[provider] === verification)
            continue;
          if (document.hidden || client.scope.signal.aborted) break;
          refreshAttempt.current[provider] = verification;
          try {
            await verify();
            if (!client.scope.signal.aborted) await refetch();
          } catch {
            // Keep the previous status and the manual Verify again action.
          }
        }
      } finally {
        refreshing.current = false;
      }
    };
    void refresh();
    const resume = () => void refresh();
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [
    client,
    setup,
    stripeVerification,
    paypalVerification,
    stripeExpired,
    paypalExpired,
    refetchStripe,
    refetchPayPal,
  ]);
  const stripeState = stripe.data?.status.state;
  const stripeIneligible =
    window.location.hash === '#stripe-account-ineligible' &&
    stripeState === 'reconciliation_required';
  useEffect(() => {
    if (
      stripeState &&
      stripeState !== 'reconciliation_required' &&
      window.location.hash === '#stripe-account-ineligible'
    )
      window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [stripeState]);
  const current = setup && (flowProvider(setup.flow) === 'stripe' ? stripe : paypal);
  const allowed =
    !!current &&
    !current.isError &&
    !current.isFetching &&
    current.data?.status.version === setup?.version &&
    current.data?.status.state === setup?.state;
  const showSetup = (value: Setup) => {
    trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSetup(value);
    setOpen(true);
  };

  return (
    <div className="payout-page">
      <div ref={heading} tabIndex={-1}>
        <PageIntro
          titleId="payout-title"
          title="Your payout accounts"
          lede="Connect Stripe or PayPal so contributions can reach you."
        />
      </div>
      {stripeIneligible && (
        <p className="payout-alert" role="status">
          This Stripe account can't accept payments yet. Finish setup in Stripe or connect another
          account.
        </p>
      )}
      <div className="payout-methods">
        <div className="payout-grid">
          <ProviderCard
            provider="stripe"
            client={client}
            query={stripe}
            setupHeld={!!setup && !open}
            holderName={holderName}
            onSetup={showSetup}
          />
          <ProviderCard
            provider="paypal"
            client={client}
            query={paypal}
            setupHeld={!!setup && !open}
            holderName={holderName}
            onSetup={showSetup}
          />
        </div>
      </div>
      {setup && !open ? (
        <Button ref={resume} tone="secondary" onClick={() => setOpen(true)}>
          Resume reviewed setup
        </Button>
      ) : null}
      {setup && current ? (
        <SetupReview
          client={client}
          flow={setup.flow}
          country={setup.country}
          open={open}
          allowed={allowed}
          onClose={(retain) => {
            setOpen(false);
            if (!retain) setSetup(null);
            requestAnimationFrame(() => {
              if (client.scope.signal.aborted) return;
              const previous = trigger.current;
              (retain
                ? resume.current
                : previous?.isConnected
                  ? previous
                  : heading.current
              )?.focus();
            });
          }}
          recheck={() => current.refetch()}
        />
      ) : null}
    </div>
  );
}
