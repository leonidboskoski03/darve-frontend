import { creatorTime, timeAgo } from '@/shared/creator-time';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  hasAccount,
  linked,
  liveCheckable,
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

/** What a check found, as a toast: green only when the account can receive. */
function checkToast(name: string, status: Receiving['data']) {
  return status.state === 'ready'
    ? { title: `${name} is ready to receive`, tone: 'success' as const }
    : hasAccount(status)
      ? { title: `${name} still needs a few details`, tone: 'warning' as const }
      : { title: `Waiting for ${name}`, tone: 'info' as const };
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
  const [busy, setBusy] = useState<'check' | 'revoke' | 'restart' | null>(null);
  const [problem, setProblem] = useState('');
  const [target, setTarget] = useState<Target | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const expired = !!query.data && staleReading(query.data.status);
  const name = providerName[provider];
  const shown = query.isError ? null : (query.data?.status ?? null);
  const account = query.isFetching || busy ? null : shown;
  const onboardingRequired =
    provider === 'stripe' && !!shown && 'onboardingRequired' in shown && !!shown.onboardingRequired;
  // A confirmation older than the server's short window still counts as ready here: payments
  // verify with the provider themselves, and the page re-checks on its own.
  const ready = !!shown && (shown.state === 'ready' || expired);
  const bound = !!shown && hasAccount(shown);
  // Setup started (the creator was sent to the provider) but no account came back yet.
  const waitingForLink = !!shown && shown.state === 'pending' && !bound;
  const startable = !!shown && ['not_connected', 'revoked'].includes(shown.state);
  const resumable =
    !!shown &&
    !ready &&
    (onboardingRequired || (['pending', 'restricted'].includes(shown.state) && !!shown.country));
  const checkable = !!shown && liveCheckable(provider, shown);
  const canDisconnect = !!shown && linked(shown.state) && shown.version !== null && !waitingForLink;
  const canStartOver =
    provider === 'stripe' ? shown?.state === 'reconciliation_required' : shown?.state === 'pending';
  const reviewed =
    !!target &&
    canDisconnect &&
    account?.version === target.version &&
    account.country === target.country;

  const [label, details] = !shown
    ? query.isError
      ? ['Unavailable', `Darve couldn’t read your ${name} status. Try again in a moment.`]
      : ['Checking', '']
    : ready
      ? ['Ready', statusText.ready[1]]
      : waitingForLink
        ? [
            `Waiting for ${name}`,
            `${name} hasn’t linked an account yet. Finish in the ${name} tab, or start again.`,
          ]
        : onboardingRequired || shown.state === 'restricted'
          ? ['Details needed', `${name} needs a few more details before you can receive payments.`]
          : statusText[shown.state];
  // The panel names what to do next; the badge already names the state.
  const headline = ready
    ? 'Ready to receive'
    : waitingForLink
      ? `Finish in the ${name} tab`
      : onboardingRequired || shown?.state === 'restricted'
        ? `Finish your details at ${name}`
        : startable
          ? 'Not linked yet'
          : label;
  const tone: BadgeTone = !shown
    ? query.isError
      ? 'danger'
      : 'neutral'
    : ready
      ? 'success'
      : startable
        ? 'neutral'
        : shown.state === 'unconfigured'
          ? 'danger'
          : 'warning';

  function closeReview() {
    setTarget(null);
    requestAnimationFrame(() => {
      if (client.scope.signal.aborted) return;
      (reviewTrigger.current ?? refreshButton.current)?.focus();
    });
  }

  /** Ask the provider now when it can know the account; otherwise re-read Darve's record. */
  async function check(announce = true) {
    if (busy) return;
    setBusy('check');
    setProblem('');
    try {
      if (checkable) {
        if (provider === 'stripe') await client.refreshStripe();
        else await client.refreshPayPal();
      }
    } catch (error) {
      if (!client.scope.signal.aborted) setProblem(receivingMessage(error));
    }
    if (client.scope.signal.aborted) return;
    const result = await query.refetch();
    if (client.scope.signal.aborted) return;
    setBusy(null);
    if (announce && result.isSuccess) {
      const status = result.data.status;
      showToast(checkToast(name, status));
    }
  }

  async function revoke() {
    if (!target || !reviewed || (!target.reconcile && !confirmed)) return;
    setBusy('revoke');
    setProblem('');
    let succeeded = false;
    try {
      if (provider === 'stripe') await client.revokeStripe(target.version, target.reconcile);
      else await client.revokePayPal(target.version, target.reconcile);
      succeeded = true;
    } catch (error) {
      if (!client.scope.signal.aborted) setProblem(receivingMessage(error));
    }
    if (client.scope.signal.aborted) return;
    await query.refetch();
    if (client.scope.signal.aborted) return;
    closeReview();
    setBusy(null);
    if (succeeded)
      showToast({ title: target.reconcile ? 'Setup checked' : `${name} disconnected` });
  }

  /** Drop a setup that never came back (nothing is bound yet), then connect again. */
  async function restart() {
    if (!account || account.version === null || busy) return;
    setBusy('restart');
    setProblem('');
    try {
      if (provider === 'stripe') await client.revokeStripe(account.version, false);
      else await client.revokePayPal(account.version, true);
      const result = await query.refetch();
      if (client.scope.signal.aborted) return;
      setBusy(null);
      if (result.isSuccess && ['not_connected', 'revoked'].includes(result.data.status.state))
        onSetup({
          flow: provider === 'stripe' ? 'stripeExisting' : 'paypal',
          country: null,
          version: result.data.status.version,
          state: result.data.status.state,
        });
    } catch (error) {
      if (client.scope.signal.aborted) return;
      setProblem(receivingMessage(error));
      setBusy(null);
      void query.refetch();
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

  function reviewConnection() {
    if (!account || account.version === null) return;
    setConfirmed(false);
    setTarget({ version: account.version, country: account.country, reconcile: canStartOver });
  }

  const steps = providerSteps({ provider, status: shown, expired: false });
  const checkLabel = checkable ? `Check with ${name}` : 'Refresh status';
  const moreActions = [];
  if (canDisconnect)
    moreActions.push({
      label: canStartOver ? 'Start over' : `Disconnect ${name}`,
      onSelect: reviewConnection,
      danger: !canStartOver,
    });

  let primary: ReactNode = null;
  let secondary: ReactNode = null;
  if (!setupHeld && shown) {
    if (startable) {
      primary = (
        <Button
          disabled={!account}
          onClick={() => openSetup(provider === 'stripe' ? 'stripeExisting' : 'paypal')}
        >
          Connect {name}
        </Button>
      );
      if (provider === 'stripe')
        secondary = (
          <Button tone="secondary" disabled={!account} onClick={() => openSetup('stripe')}>
            Create a Stripe account
          </Button>
        );
    } else if (waitingForLink) {
      const again = (
        <Button
          tone={resumable ? 'secondary' : 'primary'}
          busy={busy === 'restart'}
          disabled={!account}
          onClick={() => void restart()}
        >
          Start again
        </Button>
      );
      if (resumable) {
        primary = (
          <Button
            disabled={!account}
            onClick={() => openSetup(provider === 'paypal' ? 'paypal' : 'stripe')}
          >
            Continue on {name}
          </Button>
        );
        secondary = again;
      } else primary = again;
    } else if (resumable) {
      primary = (
        <Button
          disabled={!account}
          onClick={() => openSetup(provider === 'paypal' ? 'paypal' : 'stripe')}
        >
          Finish setup on {name}
        </Button>
      );
    } else if (shown.state === 'reconciliation_required' && canDisconnect) {
      primary = (
        <Button ref={reviewTrigger} disabled={!account} onClick={reviewConnection}>
          Start over
        </Button>
      );
    } else if (shown.state === 'unavailable' && !expired) {
      primary = (
        <Button busy={busy === 'check'} disabled={!account} onClick={() => void check()}>
          Check again
        </Button>
      );
    }
  }

  return (
    <section
      className="payout-provider"
      data-ready={ready || undefined}
      aria-labelledby={'payout-' + provider}
      aria-busy={query.isFetching || !!busy}
    >
      <header className="payout-provider__head">
        <ProviderLogo provider={provider} />
        <div className="payout-provider__title">
          <h2 id={'payout-' + provider}>{name}</h2>
          <p>
            {provider === 'stripe' ? 'Cards, paid out to your bank' : 'PayPal balance and cards'}
          </p>
        </div>
        <Badge tone={tone} dot={tone === 'warning'} className="payout-provider__state">
          {label}
        </Badge>
      </header>

      <div className="payout-provider__body">
        {!shown && !query.isError ? (
          <SkeletonGroup label={`Checking ${name} status`} className="payout-skeleton">
            <Skeleton width="80%" />
            <Skeleton width="64%" />
            <Skeleton width="72%" />
          </SkeletonGroup>
        ) : null}

        {shown && details ? (
          <p className="payout-state" data-tone={tone}>
            <strong>{headline}</strong>
            <span>{details}</span>
          </p>
        ) : null}
        {shown && shown.state !== 'unconfigured' ? (
          <ol className="payout-steps" aria-label={`${name} setup progress`}>
            {steps.map((step) => (
              <li key={step.key} className="payout-step" data-state={step.state}>
                <span className="payout-step__mark" aria-hidden="true">
                  {step.state === 'done' ? (
                    <Check size={12} strokeWidth={3} />
                  ) : step.state === 'blocked' ? (
                    <Lock size={10} />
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
        ) : null}

        {shown ? (
          <dl className="payout-facts">
            <div>
              <dt>Account</dt>
              <dd>
                {bound && shown.accountName ? (
                  <>
                    <span className="payout-account-name" title={shown.accountName}>
                      {shown.accountName}
                    </span>
                    {shown.accountLabel ? (
                      <span className="payout-account-label">{shown.accountLabel}</span>
                    ) : null}
                  </>
                ) : bound ? (
                  (shown.accountLabel ?? `${name} account`)
                ) : (
                  'Not linked yet'
                )}
              </dd>
            </div>
            <div>
              <dt>Country</dt>
              <dd>{countryName(shown.country) ?? '—'}</dd>
            </div>
            <div>
              <dt>Currencies</dt>
              <dd>
                {ready && shown.currencies.length ? (
                  <span className="payout-chips">
                    {shown.currencies.map((currency) => (
                      <span key={currency} className="payout-chip">
                        {currency}
                      </span>
                    ))}
                  </span>
                ) : (
                  'After setup'
                )}
              </dd>
            </div>
            <div>
              <dt>Viewers pay with</dt>
              <dd>
                {provider === 'stripe'
                  ? 'Card'
                  : 'walletActive' in shown && ready
                    ? shown.cardsActive
                      ? 'PayPal and card'
                      : 'PayPal'
                    : 'PayPal'}
              </dd>
            </div>
            <div>
              <dt>Paid out to</dt>
              <dd>{provider === 'stripe' ? 'Your bank, by Stripe' : 'Your PayPal balance'}</dd>
            </div>
            <div>
              <dt>Last checked</dt>
              <dd>{shown.observedAt ? <CheckedAgo at={shown.observedAt} /> : 'Not yet'}</dd>
            </div>
          </dl>
        ) : null}
        {problem ? <PayoutNotice alert>{problem}</PayoutNotice> : null}
      </div>

      <footer className="payout-provider__footer">
        {primary}
        {secondary}
        <div className="payout-provider__tools">
          <IconButton
            ref={refreshButton}
            label={checkLabel}
            busy={busy === 'check' || (query.isFetching && !busy)}
            disabled={!!busy || (!shown && !query.isError)}
            onClick={() => void check()}
          >
            <RefreshCw size={16} aria-hidden="true" />
          </IconButton>
          {bound ? (
            <IconLink
              label={`Open ${name}`}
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
          title={target.reconcile ? `Start over with ${name}?` : `Disconnect ${name}?`}
          description={
            target.reconcile
              ? `Darve checks with ${name} how the last setup ended. If an account was linked, Darve keeps it; otherwise you can start again.`
              : `Viewers can’t fund your challenges through ${name} until you connect it again.`
          }
          onDismiss={() => {
            if (!busy) closeReview();
          }}
        >
          <div className="payout-review">
            {account && (account.accountName || account.accountLabel) ? (
              <div className="payout-linked">
                {account.accountName ? (
                  <strong className="payout-account-name" title={account.accountName}>
                    {account.accountName}
                  </strong>
                ) : null}
                {account.accountLabel ? (
                  <strong
                    className={account.accountName ? 'payout-account-label' : 'payout-linked__id'}
                  >
                    {account.accountLabel}
                  </strong>
                ) : null}
                {countryName(target.country) ? (
                  <p className="payout-linked__meta">{countryName(target.country)}</p>
                ) : null}
              </div>
            ) : null}
            {!reviewed && !busy ? (
              <PayoutNotice>This account just changed. Close this and check the card.</PayoutNotice>
            ) : null}
            {problem ? <PayoutNotice alert>{problem}</PayoutNotice> : null}
            {target.reconcile ? null : (
              <Checkbox
                card
                checked={confirmed}
                disabled={!!busy || !reviewed}
                onChange={setConfirmed}
              >
                Yes, disconnect this {name} account
              </Checkbox>
            )}
            <div className="payout-actions">
              <Button
                tone={target.reconcile ? 'primary' : 'danger'}
                busy={busy === 'revoke'}
                disabled={!reviewed || (!target.reconcile && !confirmed)}
                onClick={() => void revoke()}
              >
                {target.reconcile ? 'Check and start over' : 'Disconnect'}
              </Button>
              <Button tone="quiet" disabled={!!busy} onClick={closeReview}>
                {target.reconcile ? 'Cancel' : 'Keep it'}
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
  // When each provider was last checked automatically on this page.
  const checkedAt = useRef<Partial<Record<Provider, number>>>({});
  const refreshing = useRef(false);
  // The newest reading of a provider, read straight from the query cache inside async checks.
  const reading = (provider: Provider) => {
    const key = client.scope.key(['receiving', provider]);
    return {
      status: client.scope.queryClient.getQueryData<Reading>(key)?.status,
      fetching: client.scope.queryClient.getQueryState(key)?.fetchStatus === 'fetching',
      refetch: () => client.scope.queryClient.refetchQueries({ queryKey: key, exact: true }),
    };
  };

  /**
   * Ask a provider about the account without the creator pressing anything: when the page opens,
   * when they come back to it (for example from the provider's tab), and after a setup handoff.
   * A ready account is re-checked only after a long absence; one still in setup on every return.
   */
  const autoCheck = useRef(async (only?: Provider) => {
    if (document.hidden || client.scope.signal.aborted || refreshing.current) return;
    refreshing.current = true;
    try {
      for (const provider of ['stripe', 'paypal'] as const) {
        if (only && provider !== only) continue;
        const query = reading(provider);
        const status = query.status;
        if (!status || query.fetching) continue;
        const ready = status.state === 'ready' || staleReading(status);
        const inSetup =
          !ready && linked(status.state) && status.state !== 'reconciliation_required';
        if (!ready && !inSetup) continue;
        const last = checkedAt.current[provider];
        if (!only) {
          if (ready && last === undefined && !staleReading(status)) {
            checkedAt.current[provider] = Date.now();
            continue;
          }
          if (last !== undefined && Date.now() - last < (ready ? RECHECK_MS : 10_000)) continue;
        }
        if (document.hidden || client.scope.signal.aborted) break;
        checkedAt.current[provider] = Date.now();
        try {
          if (liveCheckable(provider, status))
            await (provider === 'stripe' ? client.refreshStripe() : client.refreshPayPal());
        } catch {
          // Keep the previous status; the card's Check button stays available.
        }
        if (!client.scope.signal.aborted) await query.refetch();
      }
    } finally {
      refreshing.current = false;
    }
  });
  const stripeState = stripe.data?.status.state;
  const paypalState = paypal.data?.status.state;
  useEffect(() => {
    if (setup) return;
    const check = autoCheck.current;
    void check();
    const resume = () => void check();
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }, [setup, stripeState, paypalState, stripeExpired, paypalExpired]);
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
          onReturn={() => {
            const provider = flowProvider(setup.flow);
            setOpen(false);
            setSetup(null);
            // Closing on return from the provider tab is not a keyboard action: put focus back
            // on the button without the keyboard focus ring.
            requestAnimationFrame(() => {
              const previous = trigger.current;
              if (client.scope.signal.aborted || !previous?.isConnected) return;
              previous.blur();
              previous.focus({ focusVisible: false });
            });
            void autoCheck.current(provider).then(() => {
              if (client.scope.signal.aborted) return;
              const status = reading(provider).status;
              if (status) showToast(checkToast(providerName[provider], status));
            });
          }}
          onProviderHandoff={onProviderHandoff}
        />
      ) : null}
    </div>
  );
}
