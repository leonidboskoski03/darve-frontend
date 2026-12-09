import { creatorTime, timeAgo } from '@/shared/creator-time';
import { useEffect, useRef, useState } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import {
  Check,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Lock,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ActionMenu } from '@/design-system/action-menu';
import { Badge, type BadgeTone } from '@/design-system/badge';
import { Skeleton, SkeletonGroup } from '@/design-system/skeleton';
import { Tooltip } from '@/design-system/tooltip';
import { TitleRow } from '@/design-system/info-tip';
import { IconButton, IconLink } from '@/design-system/icon-button';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { Checkbox } from '@/design-system/checkbox';
import { showToast } from '@/design-system/toast-store';
import { PayoutNotice } from './notice';
import type { CreatorSession } from '@/services/creator-session/index';
import { createReceivingClient } from '@/services/receiving/index';
import {
  flowProvider,
  providerName,
  receivingMessage,
  statusText,
  staleReading,
  RECHECK_MS,
  useReceivingStatus,
  type Client,
  type Flow,
  type Provider,
  type Reading,
  type Receiving,
} from './model';
import {
  countryName,
  linked,
  payoutOverview,
  providerDashboard,
  providerSteps,
  receivingReady,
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

/** "2 min ago", kept current; the exact time shows on hover or focus. */
function CheckedAgo({ at }: { at: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <Tooltip label={creatorTime(at)}>
      <time dateTime={at} tabIndex={0} className="payout-linked__time">
        {timeAgo(Date.parse(at), now)}
      </time>
    </Tooltip>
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
  const [busy, setBusy] = useState<'verify' | 'revoke' | null>(null);
  const [problem, setProblem] = useState('');
  const [target, setTarget] = useState<Target | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const expired = !!query.data && staleReading(query.data.status);
  const name = providerName[provider];
  const shown = query.isError ? null : (query.data?.status ?? null);
  const account = query.isFetching || busy ? null : shown;
  const verificationExpired =
    expired && (shown?.state === 'ready' || shown?.state === 'unavailable');
  const onboardingRequired =
    provider === 'stripe' && shown && 'onboardingRequired' in shown && shown.onboardingRequired;
  const state = verificationExpired || onboardingRequired ? 'connected' : shown?.state;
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
  const startable = shown && ['not_connected', 'revoked'].includes(shown.state);
  const resumable =
    shown && ['pending', 'restricted', 'unavailable'].includes(shown.state) && !!shown.country;
  const canVerify = shown && !['unconfigured', 'not_connected', 'revoked'].includes(shown.state);
  const canDisconnect = canVerify && shown.version !== null;
  const canStartOver =
    provider === 'stripe' ? shown?.state === 'reconciliation_required' : shown?.state === 'pending';
  const reviewed =
    !!target &&
    !!canDisconnect &&
    account?.version === target.version &&
    account.country === target.country;

  function closeReview() {
    setTarget(null);
    requestAnimationFrame(() => {
      if (client.scope.signal.aborted) return;
      (reviewTrigger.current ?? refreshButton.current)?.focus();
    });
  }

  async function command(kind: 'verify' | 'revoke') {
    if (!account || (kind === 'verify' ? !canVerify : !target || !reviewed || !confirmed)) return;
    setBusy(kind);
    setProblem('');
    let succeeded = false;
    try {
      if (kind === 'verify') {
        if (provider === 'stripe') await client.refreshStripe();
        else await client.refreshPayPal();
      } else if (target) {
        if (provider === 'stripe') await client.revokeStripe(target.version, target.reconcile);
        else await client.revokePayPal(target.version, target.reconcile);
      }
      succeeded = true;
    } catch (error) {
      if (!client.scope.signal.aborted) setProblem(receivingMessage(error));
    } finally {
      if (!client.scope.signal.aborted) {
        const result = await query.refetch();
        if (!client.scope.signal.aborted) {
          if (target) closeReview();
          setBusy(null);
          if (succeeded && result.isSuccess) {
            const verified = providerSteps({
              provider,
              status: result.data.status,
              expired: staleReading(result.data.status),
            }).every((step) => step.state === 'done');
            const title =
              kind === 'verify'
                ? verified
                  ? 'Verified'
                  : 'Verification checked'
                : target?.reconcile
                  ? 'Setup checked'
                  : 'Disconnect completed';
            showToast({ title });
          }
        }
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
  const setupComplete = steps.every((step) => step.state === 'done');
  const linkedAccount = shown && linked(shown.state) ? shown : null;
  const setupFlow =
    provider === 'paypal'
      ? 'paypal'
      : startable && !onboardingRequired
        ? 'stripeExisting'
        : 'stripe';
  const canSetUp = !setupHeld && !!(startable || resumable);
  const setupPrimary =
    canSetUp && (onboardingRequired || (!verificationExpired && state !== 'unavailable'));
  const setupLabel = startable ? 'Connect' : 'Continue setup';
  const verifyLabel =
    verificationExpired || state === 'ready' || state === 'unavailable' ? 'Verify again' : 'Verify';

  function reviewConnection() {
    if (!account || account.version === null) return;
    setConfirmed(false);
    setTarget({ version: account.version, country: account.country, reconcile: canStartOver });
  }

  async function checkStatus() {
    setProblem('');
    const result = await query.refetch();
    if (!client.scope.signal.aborted && result.isSuccess) showToast({ title: 'Status checked' });
  }

  const moreActions = [];
  if (canSetUp && provider === 'stripe' && !onboardingRequired) {
    moreActions.push(
      startable
        ? { label: 'Set up a test account', onSelect: () => openSetup('stripe') }
        : { label: 'Connect existing account', onSelect: () => openSetup('stripeExisting') },
    );
  }
  if (canSetUp && !setupPrimary) {
    moreActions.push({ label: setupLabel, onSelect: () => openSetup(setupFlow) });
  }
  if (setupPrimary && canVerify) {
    moreActions.push({ label: verifyLabel, onSelect: () => void command('verify') });
  }
  if (canDisconnect) {
    moreActions.push({
      label: canStartOver ? 'Start over' : 'Disconnect',
      onSelect: reviewConnection,
    });
  }

  return (
    <section
      className="payout-provider"
      aria-labelledby={'payout-' + provider}
      aria-busy={query.isFetching || !!busy}
    >
      <header className="payout-provider__head">
        <ProviderLogo provider={provider} />
        <h2 id={'payout-' + provider}>{name}</h2>
        <Badge tone={tone} dot={tone === 'warning'} className="payout-provider__state">
          {label}
        </Badge>
      </header>

      {linkedAccount ? (
        <div className="payout-linked" role="group" aria-label="Linked account">
          <div className="payout-linked__heading">
            <strong className="payout-linked__id">
              {linkedAccount.accountLabel ?? 'Linked account'}
            </strong>
            {setupComplete ? <span>Test environment</span> : null}
          </div>
          <p className="payout-linked__meta">
            <span>
              {[
                countryName(linkedAccount.country) ?? 'Country not reported',
                ...(!expired ? linkedAccount.currencies : []),
              ].join(' · ')}
            </span>
            {linkedAccount.observedAt ? (
              <span>
                Checked <CheckedAgo at={linkedAccount.observedAt} />
              </span>
            ) : null}
            {'walletActive' in linkedAccount ? (
              <>
                <span>
                  Wallet {linkedAccount.walletActive && !expired ? 'confirmed' : 'unconfirmed'}
                </span>
                <span>
                  Cards {linkedAccount.cardsActive && !expired ? 'confirmed' : 'unconfirmed'}
                </span>
              </>
            ) : null}
          </p>
        </div>
      ) : null}

      {shown && !setupComplete ? (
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
      ) : !shown && !query.isError ? (
        <SkeletonGroup label={`Checking ${name} status`} className="payout-skeleton">
          <Skeleton shape="pill" height="1.9rem" />
          <Skeleton width="72%" />
          <Skeleton width="54%" />
        </SkeletonGroup>
      ) : null}

      {problem ? <PayoutNotice alert>{problem}</PayoutNotice> : null}
      {query.isError ||
      verificationExpired ||
      state === 'unavailable' ||
      state === 'unconfigured' ||
      state === 'restricted' ||
      state === 'reconciliation_required' ? (
        <PayoutNotice>{details}</PayoutNotice>
      ) : shown && !setupComplete ? (
        <p className="payout-summary">{details}</p>
      ) : null}

      <footer className="payout-provider__footer">
        {setupPrimary ? (
          <Button disabled={!account} onClick={() => openSetup(setupFlow)}>
            {setupLabel}
          </Button>
        ) : canVerify ? (
          <Button
            busy={busy === 'verify'}
            disabled={!account}
            onClick={() => void command('verify')}
          >
            {verifyLabel}
          </Button>
        ) : null}
        <div className="payout-provider__tools">
          <IconButton
            ref={refreshButton}
            label="Refresh status"
            busy={(query.isFetching && !busy) || (setupPrimary && busy === 'verify')}
            disabled={!!busy}
            onClick={() => void checkStatus()}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </IconButton>
          {linkedAccount ? (
            <IconLink
              label="Open provider dashboard"
              href={providerDashboard[provider]}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={16} aria-hidden="true" />
            </IconLink>
          ) : null}
          {moreActions.length ? (
            <ActionMenu
              triggerRef={reviewTrigger}
              label="More actions"
              actions={moreActions}
              disabled={!account}
            />
          ) : null}
        </div>
      </footer>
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
            if (!busy) closeReview();
          }}
        >
          <div className="payout-review">
            {!target.reconcile ? (
              <PayoutNotice>
                Viewers can only contribute while a verified payout account is connected.
              </PayoutNotice>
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
              <PayoutNotice>
                The account changed. Close this review and check current status.
              </PayoutNotice>
            ) : null}
            <Checkbox
              card
              checked={confirmed}
              disabled={!!busy || !reviewed}
              onChange={setConfirmed}
            >
              {target.reconcile
                ? 'I want Darve to check this setup before starting over.'
                : 'I want to disconnect this receiving account.'}
            </Checkbox>
            <div className="payout-actions">
              <Button
                tone="danger"
                busy={busy === 'revoke'}
                disabled={!reviewed || !confirmed}
                onClick={() => void command('revoke')}
              >
                {target.reconcile ? 'Check setup' : 'Confirm disconnect'}
              </Button>
              <Button tone="quiet" disabled={!!busy} onClick={closeReview}>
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
}: {
  session: CreatorSession;
  compact?: boolean;
  /** All-time money summary, composed by the route. */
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
  const stripeExpired = !!stripe.data && staleReading(stripe.data.status);
  const paypalExpired = !!paypal.data && staleReading(paypal.data.status);
  const stripeVerified = stripeExpired || stripe.data?.status.state === 'ready';
  const paypalVerified = paypalExpired || paypal.data?.status.state === 'ready';
  // When each provider was last verified automatically on this page.
  const checkedAt = useRef<Partial<Record<Provider, number>>>({});
  const refreshing = useRef(false);
  const { refetch: refetchStripe } = stripe;
  const { refetch: refetchPayPal } = paypal;
  useEffect(() => {
    if (setup) return;
    const refresh = async () => {
      if (document.hidden || client.scope.signal.aborted || refreshing.current) return;
      refreshing.current = true;
      try {
        for (const [provider, verified, stale, verify, refetch] of [
          ['stripe', stripeVerified, stripeExpired, client.refreshStripe, refetchStripe],
          ['paypal', paypalVerified, paypalExpired, client.refreshPayPal, refetchPayPal],
        ] as const) {
          // Only accounts the provider confirmed before; setup states have their own actions.
          if (!verified) continue;
          // One live check when the page opens; again only after a long absence. Payments verify
          // with the provider themselves, so the card does not need to chase the 30-second window.
          const last = checkedAt.current[provider];
          if (last === undefined && !stale) {
            checkedAt.current[provider] = Date.now();
            continue;
          }
          if (last !== undefined && Date.now() - last < RECHECK_MS) continue;
          if (document.hidden || client.scope.signal.aborted) break;
          checkedAt.current[provider] = Date.now();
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
    stripeVerified,
    paypalVerified,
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
  const failed = stripe.isError && paypal.isError;

  return (
    <div className={compact ? 'payout-page payout-page--compact' : 'payout-page'}>
      {!compact && (
        <header className="payout-title">
          <TitleRow
            topic="how receiving works"
            info="Connect a Stripe or PayPal account and finish its steps, then verify it here. While it is verified, viewers can fund your challenges through it."
          >
            <h1 ref={heading} tabIndex={-1}>
              Payout settings
            </h1>
          </TitleRow>
        </header>
      )}
      {linkNotice && !setup && <PayoutNotice>{linkNotice}</PayoutNotice>}
      {!compact ? (
        <section
          className="payout-overview"
          data-tone={overview?.tone ?? (failed ? 'danger' : 'neutral')}
          aria-labelledby="payout-overview-title"
        >
          <span className="payout-overview__icon" aria-hidden="true">
            {overview?.tone === 'success' ? (
              <CircleCheck size={20} />
            ) : overview?.tone === 'warning' || failed ? (
              <CircleAlert size={20} />
            ) : (
              <ShieldCheck size={20} />
            )}
          </span>
          <div className="payout-overview__copy">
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
          <ul className="payout-overview__providers" aria-label="Payout accounts">
            {readings.map((reading) => {
              const ready = receivingReady(reading);
              return (
                <li
                  key={reading.provider}
                  data-ready={ready || undefined}
                  aria-label={
                    (reading.provider === 'stripe' ? 'Stripe' : 'PayPal') +
                    (ready ? ' ready' : ' not ready')
                  }
                >
                  {ready ? (
                    <CircleCheck size={14} aria-hidden="true" />
                  ) : (
                    <span aria-hidden="true" />
                  )}
                  {reading.provider === 'stripe' ? 'Stripe' : 'PayPal'}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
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
