import { creatorTime } from '@/shared/creator-time';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  Check,
  CircleAlert,
  CircleCheck,
  FlaskConical,
  Info,
  Lock,
  RefreshCw,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { Badge, type BadgeTone } from '@/design-system/badge';
import { Skeleton, SkeletonGroup } from '@/design-system/skeleton';
import { Tooltip } from '@/design-system/tooltip';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import {
  flowProvider,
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
import {
  countryName,
  payoutOverview,
  providerSteps,
  receivingReady,
  timeLeft,
  validityLeft,
} from './payout-status';
import { SetupReview } from './setup';
import { stripeReturnNotice } from './stripe-return';
import './workspace.css';

type Setup = {
  flow: Flow;
  country: string | null;
  version: number | null;
  state: Receiving['data']['state'];
};
type Target = { version: number; country: string | null; reconcile: boolean };

function ProviderLogo({ provider }: { provider: Provider }) {
  return (
    <span className={'payout-logo payout-logo--' + provider} aria-hidden="true">
      {provider === 'stripe' ? (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
          <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 7.667 0 4.764 2.372 4.764 6.248c0 4.108 2.756 5.75 7.23 7.414 2.427.917 3.245 1.563 3.245 2.558 0 .978-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C6.417 22.93 9.435 24 12.99 24c4.719 0 8.03-2.355 8.03-6.386 0-4.035-2.48-5.696-7.044-8.464z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
          <path d="M7.076 21.337H2.47a.641.641 0 0 1-.633-.74L4.944.901C5.026.382 5.474 0 5.998 0h7.46c2.57 0 4.578.543 5.69 1.81 1.01 1.15 1.304 2.42 1.012 4.287-.023.143-.047.288-.077.437-.983 5.05-4.349 6.797-8.647 6.797h-2.19c-.524 0-.968.382-1.05.9l-1.12 7.106zm14.146-14.42a3.35 3.35 0 0 0-.607-.541c-.013.076-.026.175-.041.254-.93 4.778-4.005 7.201-9.138 7.201h-2.19a.563.563 0 0 0-.556.479l-1.187 7.527h-.506l-.24 1.516a.56.56 0 0 0 .554.647h3.882c.46 0 .85-.334.922-.788.06-.311.76-4.825.76-4.825a.932.932 0 0 1 .922-.788h.58c3.76 0 6.705-1.528 7.565-5.946.36-1.847.174-3.388-.777-4.471z" />
        </svg>
      )}
    </span>
  );
}

/** A small "i" button that explains a term on hover or keyboard focus. */
export function InfoTip({ topic, label }: { topic: string; label: string }) {
  return (
    <Tooltip label={label}>
      <button type="button" className="payout-info" aria-label={`About ${topic}`}>
        <Info size={13} aria-hidden="true" />
      </button>
    </Tooltip>
  );
}

/** How much of the provider's confirmation is still current, as a draining bar. */
function ValidityMeter({
  observedAt,
  validUntil,
  deadline,
  expired,
}: {
  observedAt: string | null;
  validUntil: string | null;
  deadline: number | null;
  expired: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (deadline === null || expired) return;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [deadline, expired]);
  const left = expired ? 0 : validityLeft(observedAt, validUntil, deadline, now);
  if (left === null) return null;
  const low = left < 0.2;
  return (
    <div className="payout-validity" data-low={low || expired ? 'true' : undefined}>
      <div className="payout-validity__text">
        <span>
          Verification{' '}
          <InfoTip
            topic="verification"
            label="Darve asks the provider to confirm receiving and trusts that answer for a limited time. When it runs out, Darve checks again."
          />
        </span>
        <span>
          {expired || deadline === null
            ? 'Expired'
            : `Valid for ${timeLeft(Math.max(0, deadline - now))}`}
        </span>
      </div>
      <span className="payout-validity__track" aria-hidden="true">
        <span
          className="payout-validity__fill"
          style={{ transform: `scaleX(${left.toFixed(3)})` }}
        />
      </span>
    </div>
  );
}

function ProviderCard({
  provider,
  query,
  client,
  setupHeld,
  onSetup,
}: {
  provider: Provider;
  query: UseQueryResult<Reading>;
  client: Client;
  setupHeld: boolean;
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
            : 'Verification expired. Verify again to confirm receiving.',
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
  const canVerify =
    account && !['unconfigured', 'not_connected', 'revoked'].includes(account.state);
  const canDisconnect = canVerify && account.version !== null;
  const canStartOver =
    provider === 'stripe'
      ? account?.state === 'reconciliation_required'
      : account?.state === 'pending';
  const reviewed =
    !!target &&
    !!canDisconnect &&
    account.version === target.version &&
    account.country === target.country;

  async function command(kind: 'verify' | 'revoke') {
    if (busy || (kind === 'verify' ? !canVerify : !target || !reviewed || !confirmed)) return;
    setBusy(true);
    setNotice('');
    setProblem('');
    try {
      if (kind === 'verify') {
        if (provider === 'stripe') await client.refreshStripe();
        else await client.refreshPayPal();
      } else if (target) {
        if (provider === 'stripe') await client.revokeStripe(target.version, target.reconcile);
        else await client.revokePayPal(target.version, target.reconcile);
      }
      if (!client.scope.signal.aborted)
        setNotice(
          kind === 'verify'
            ? 'Provider verification completed. Check the status above.'
            : target?.reconcile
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

  const shown = account ?? (query.isError ? null : (query.data?.status ?? null));
  const steps = providerSteps({ provider, status: shown, expired });
  const tone: BadgeTone = !state
    ? 'neutral'
    : state === 'ready'
      ? 'success'
      : state === 'not_connected' || state === 'revoked'
        ? 'neutral'
        : state === 'unconfigured'
          ? 'danger'
          : 'warning';
  const walletOk = !!shown && 'walletActive' in shown && !expired && shown.walletActive;
  const cardsOk = !!shown && 'cardsActive' in shown && !expired && shown.cardsActive === true;

  return (
    <section
      className="payout-provider"
      data-tone={tone}
      aria-labelledby={'payout-' + provider}
      aria-busy={!account && !query.isError ? true : undefined}
    >
      <header className="payout-provider__head">
        <ProviderLogo provider={provider} />
        <div className="payout-provider__name">
          <h2 id={'payout-' + provider}>{name}</h2>
          <p>
            {shown?.accountLabel ??
              (provider === 'stripe' ? 'Stripe Connect' : 'PayPal seller account')}
          </p>
        </div>
        <Badge tone={tone} dot={tone === 'warning'} className="payout-provider__state">
          {label}
        </Badge>
      </header>

      {shown ? (
        <ol className="payout-steps" aria-label={`${name} setup progress`}>
          {steps.map((step) => (
            <li key={step.key} className="payout-step" data-state={step.state}>
              <span className="payout-step__mark" aria-hidden="true">
                {step.state === 'done' ? (
                  <Check size={13} strokeWidth={3} />
                ) : step.state === 'blocked' ? (
                  <Lock size={11} />
                ) : null}
              </span>
              <span className="payout-step__label">
                {step.label}
                <span className="sr-only">
                  {step.state === 'done'
                    ? ', done'
                    : step.state === 'current'
                      ? ', next step'
                      : step.state === 'blocked'
                        ? ', unavailable'
                        : ', not yet'}
                </span>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <SkeletonGroup label={`Checking ${name} status`} className="payout-skeleton">
          <Skeleton shape="pill" height="1.9rem" />
          <Skeleton width="72%" />
          <Skeleton width="54%" />
        </SkeletonGroup>
      )}

      <p className="payout-summary" role="status">
        {details}
      </p>

      {shown && (shown.state === 'ready' || shown.state === 'unavailable') ? (
        <ValidityMeter
          observedAt={shown.observedAt}
          validUntil={shown.validUntil}
          deadline={query.data?.deadline ?? null}
          expired={expired}
        />
      ) : null}

      {shown && (
        <dl className="payout-facts">
          <div>
            <dt>Country</dt>
            <dd>{countryName(shown.country) ?? '—'}</dd>
          </div>
          <div>
            <dt>
              Currencies
              <InfoTip
                topic="currencies"
                label="Currencies this account is verified to receive. Challenges in other currencies cannot be funded through it."
              />
            </dt>
            <dd>
              {!expired && shown.currencies.length ? (
                <span className="payout-chips">
                  {shown.currencies.map((currency) => (
                    <span key={currency} className="payout-chip">
                      {currency}
                    </span>
                  ))}
                </span>
              ) : (
                '—'
              )}
            </dd>
          </div>
          {'walletActive' in shown ? (
            <>
              <div>
                <dt>PayPal wallet</dt>
                <dd>
                  <Badge size="sm" tone={walletOk ? 'success' : 'neutral'}>
                    {walletOk ? 'Confirmed' : 'Unconfirmed'}
                  </Badge>
                </dd>
              </div>
              <div>
                <dt>
                  Card payments
                  <InfoTip
                    topic="card payments"
                    label="Whether viewers can pay by card through your PayPal account, not only from a PayPal balance."
                  />
                </dt>
                <dd>
                  <Badge size="sm" tone={cardsOk ? 'success' : 'neutral'}>
                    {cardsOk ? 'Confirmed' : 'Unconfirmed'}
                  </Badge>
                </dd>
              </div>
            </>
          ) : null}
          {shown.observedAt ? (
            <div>
              <dt>Last checked</dt>
              <dd>{creatorTime(shown.observedAt)}</dd>
            </div>
          ) : null}
        </dl>
      )}
      {problem ? (
        <p className="payout-feedback payout-feedback--problem" role="alert">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{problem}</span>
        </p>
      ) : null}
      {notice ? (
        <p className="payout-feedback" role="status">
          <CircleCheck size={16} aria-hidden="true" />
          <span>{notice}</span>
        </p>
      ) : null}
      <div className="payout-actions">
        {(startable || resumable) &&
          !setupHeld &&
          (provider === 'stripe' ? (
            <>
              {!onboardingRequired && (
                <Button onClick={() => openSetup('stripeExisting')}>Connect existing Stripe</Button>
              )}
              <Button
                tone={onboardingRequired ? 'primary' : 'secondary'}
                onClick={() => openSetup('stripe')}
              >
                {startable ? 'Set up a Stripe test account' : 'Continue Stripe onboarding'}
              </Button>
            </>
          ) : (
            <Button onClick={() => openSetup('paypal')}>
              {startable ? 'Connect PayPal' : 'Continue PayPal setup'}
            </Button>
          ))}
        {canVerify ? (
          <Button
            tone={verificationExpired || state === 'unavailable' ? 'primary' : 'secondary'}
            onClick={() => void command('verify')}
          >
            <ShieldCheck size={16} aria-hidden="true" />
            {verificationExpired ? `Verify ${name} again` : `Verify ${name} receiving`}
          </Button>
        ) : null}
        <Button
          tone="secondary"
          disabled={busy || query.isFetching}
          onClick={() => {
            setNotice('');
            setProblem('');
            void query.refetch();
          }}
        >
          <RefreshCw
            size={16}
            aria-hidden="true"
            className={query.isFetching ? 'payout-refresh-icon is-spinning' : 'payout-refresh-icon'}
          />
          Check {name} status
        </Button>
        {canDisconnect ? (
          <Button
            tone="quiet"
            className="payout-disconnect"
            onClick={() => {
              setConfirmed(false);
              setTarget({
                version: account.version!,
                country: account.country,
                reconcile: canStartOver,
              });
            }}
          >
            {canStartOver ? 'Start over' : 'Disconnect'} {name}
          </Button>
        ) : null}
      </div>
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
            {!target.reconcile ? (
              <p className="payout-warning">
                <TriangleAlert size={16} aria-hidden="true" />
                <span>
                  Viewers can only contribute while a verified payout account is connected.
                </span>
              </p>
            ) : null}
            <dl className="payout-facts payout-facts--review">
              {account?.accountLabel ? (
                <div>
                  <dt>Account</dt>
                  <dd>{account.accountLabel}</dd>
                </div>
              ) : null}
              <div>
                <dt>Account country</dt>
                <dd>{countryName(target.country) ?? 'Unavailable'}</dd>
              </div>
            </dl>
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
                onClick={() => void command('revoke')}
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
  compact = false,
  onProviderHandoff,
  earnings,
}: {
  session: CreatorSession;
  compact?: boolean;
  /** All-time money summary, composed by the route. */
  earnings?: ReactNode;
  onProviderHandoff?: (() => void) | undefined;
}) {
  const [client] = useState(() => createReceivingClient(session));
  const [setup, setSetup] = useState<Setup | null>(null);
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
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
  // Why a Stripe link came back unfinished, read once from the return address.
  const [linkNotice] = useState(() => stripeReturnNotice(window.location.hash));
  useEffect(() => {
    if (linkNotice) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, [linkNotice]);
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

  const readings = [
    {
      provider: 'stripe' as const,
      status: stripe.isError ? null : (stripe.data?.status ?? null),
      expired: stripeExpired,
    },
    {
      provider: 'paypal' as const,
      status: paypal.isError ? null : (paypal.data?.status ?? null),
      expired: paypalExpired,
    },
  ];
  const overview = payoutOverview(readings);
  const readyCount = readings.filter(receivingReady).length;
  const failed = stripe.isError && paypal.isError;

  return (
    <div className={compact ? 'payout-page payout-page--compact' : 'payout-page'}>
      {!compact && (
        <header className="payout-title">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              Payout settings
            </h1>
            <p>Connect and verify the accounts that receive viewer contributions.</p>
          </div>
          <Tooltip label="Stripe and PayPal run in test mode here. Payments use test cards and accounts; no real money moves.">
            <button type="button" className="payout-environment">
              <FlaskConical size={15} aria-hidden="true" /> Test environment
            </button>
          </Tooltip>
        </header>
      )}
      {linkNotice && !setup && (
        <p className="payout-feedback payout-feedback--problem" role="status">
          <CircleAlert size={16} aria-hidden="true" />
          <span>{linkNotice}</span>
        </p>
      )}
      {!compact ? (
        <section
          className="payout-overview"
          data-tone={overview?.tone ?? (failed ? 'danger' : 'neutral')}
          aria-labelledby="payout-overview-title"
        >
          <span className="payout-overview__ring" aria-hidden="true">
            {overview?.tone === 'success' ? (
              <CircleCheck size={26} />
            ) : overview?.tone === 'warning' || failed ? (
              <CircleAlert size={26} />
            ) : (
              <ShieldCheck size={26} />
            )}
          </span>
          <div className="payout-overview__copy">
            <p className="payout-overview__eyebrow">Receiving status</p>
            <h2 id="payout-overview-title">
              {overview?.title ??
                (failed ? 'Status could not be checked' : 'Checking your payout accounts…')}
            </h2>
            <p>
              {overview?.detail ??
                (failed
                  ? 'Darve could not reach the account service. Check each account below.'
                  : 'Reading the current status from Stripe and PayPal.')}
            </p>
          </div>
          <div className="payout-overview__count" aria-label={`${readyCount} of 2 accounts ready`}>
            <strong>{overview ? readyCount : '–'}</strong>
            <span>of 2 ready</span>
          </div>
        </section>
      ) : null}
      {!compact && earnings ? earnings : null}
      <div className="payout-grid">
        <ProviderCard
          provider="stripe"
          client={client}
          query={stripe}
          setupHeld={!!setup && !open}
          onSetup={showSetup}
        />
        <ProviderCard
          provider="paypal"
          client={client}
          query={paypal}
          setupHeld={!!setup && !open}
          onSetup={showSetup}
        />
      </div>
      {!compact && (
        <aside className="payout-guide" aria-labelledby="payout-guide-title">
          <h2 id="payout-guide-title">How receiving works</h2>
          <ol>
            <li>
              <strong>Connect</strong>
              <span>Link a Stripe or PayPal account and finish its steps with the provider.</span>
            </li>
            <li>
              <strong>Verify</strong>
              <span>Return here and verify receiving. Darve asks the provider to confirm.</span>
            </li>
            <li>
              <strong>Receive</strong>
              <span>
                While an account is verified, viewers can fund your challenges through it.
              </span>
            </li>
          </ol>
        </aside>
      )}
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
          onProviderHandoff={onProviderHandoff}
        />
      ) : null}
    </div>
  );
}
