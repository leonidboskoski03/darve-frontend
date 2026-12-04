import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import { NavigationLink } from '@/design-system/navigation-link';
import type { CreatorSession } from '@/services/creator-session/index';
import {
  createReceivingClient,
  ReceivingError,
  receivingUncertain,
  type ReceivingAttempt,
} from '@/services/receiving/index';
import {
  providerName,
  receivingMessage,
  useReceivingStatus,
  type Provider,
  type Reading,
} from './model';
import { stripeReturnNotice } from './stripe-return';

type Attempt = ReceivingAttempt<'stripeExisting'> | ReceivingAttempt<'paypal'>;

function action(provider: Provider, reading: Reading | undefined) {
  const account = reading?.status;
  if (!account) return { kind: 'loading' as const };
  const onboardingRequired = 'onboardingRequired' in account && account.onboardingRequired;
  if (account.state === 'ready' && !onboardingRequired) return { kind: 'connected' as const };
  if (account.state === 'unconfigured') return { kind: 'unavailable' as const };
  if (['not_connected', 'revoked'].includes(account.state)) return { kind: 'link' as const };
  // A link left unfinished on the provider's page can simply be started again. Only a
  // Stripe link has no country before it finishes; a pending country means Darve
  // created the account, which is finished in payout settings.
  if (
    account.state === 'pending' &&
    (provider === 'paypal' || (provider === 'stripe' && account.country === null))
  )
    return { kind: 'link' as const };
  // An earlier attempt whose outcome is unknown is checked first, then linking goes on.
  if (account.state === 'reconciliation_required' && account.version !== null)
    return { kind: 'check' as const, version: account.version };
  return { kind: 'manage' as const };
}

/**
 * Setup-wizard payouts step in the founder's layout: one button per provider that
 * links an account the creator already has, going straight to Stripe or PayPal.
 * The provider reports the account's country, so nothing is asked here. Creating a
 * new account through Darve stays in payout settings.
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
  // Why a Stripe link came back unfinished, read once from the return address.
  const [linkNotice] = useState(() => stripeReturnNotice(window.location.hash));
  useEffect(() => {
    if (linkNotice)
      window.history.replaceState(
        window.history.state,
        '',
        window.location.pathname + window.location.search,
      );
  }, [linkNotice]);
  const [consent, setConsent] = useState(false);
  // PayPal asks for consent only once the creator chooses to link it.
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState<Provider | null>(null);
  const [problem, setProblem] = useState<{ provider: Provider; text: string } | null>(null);
  // An uncertain start is retried with the same attempt, never a second new one.
  const retry = useRef<Partial<Record<Provider, Attempt>>>({});
  // Coming back with the browser's Back button can restore this page from the cache
  // mid-handoff; clear the busy state and read the provider status again.
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setWorking(null);
      void queries.stripe.refetch();
      void queries.paypal.refetch();
    };
    window.addEventListener('pageshow', restore);
    return () => window.removeEventListener('pageshow', restore);
  });
  // The provider last opened in a new tab; its result is checked when this tab is back
  // in front. PayPal does not send the creator back, so it is asked directly.
  const [handedOff, setHandedOff] = useState<Provider | null>(null);
  const awaiting = useRef<Provider | null>(null);
  const checking = useRef(false);
  // Shown while that check runs, so the button does not look stale.
  const [checkingNow, setCheckingNow] = useState<Provider | null>(null);
  // A PayPal link left pending by an earlier visit is checked once when the step opens.
  const pendingChecked = useRef(false);
  useEffect(() => {
    const check = async (provider = awaiting.current) => {
      if (!provider || document.hidden || checking.current) return;
      checking.current = true;
      setCheckingNow(provider);
      try {
        let reading = (await queries[provider].refetch()).data;
        if (client.scope.signal.aborted) return;
        if (provider === 'paypal' && reading?.status.state === 'pending') {
          await client.refreshPayPal().catch(() => undefined);
          if (client.scope.signal.aborted) return;
          reading = (await queries.paypal.refetch()).data;
        }
        if (action(provider, reading).kind === 'connected' && awaiting.current === provider) {
          awaiting.current = null;
          setHandedOff(null);
        }
      } finally {
        checking.current = false;
        if (!client.scope.signal.aborted) setCheckingNow(null);
      }
    };
    if (!pendingChecked.current && queries.paypal.data?.status.state === 'pending') {
      pendingChecked.current = true;
      void check('paypal');
    }
    const onFocus = () => void check();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  });
  const connected = (['stripe', 'paypal'] as const).some(
    (provider) => action(provider, queries[provider].data).kind === 'connected',
  );

  async function link(provider: Provider) {
    if (working) return;
    setWorking(provider);
    setProblem(null);
    setHandedOff(null);
    let leaving = false;
    // The provider opens in a new tab so the wizard stays here. The tab is opened during
    // the click, before any request, so the browser does not block it; it is pointed at
    // the provider once Darve has prepared the link, or closed if nothing comes of it.
    let tab: Window | null = window.open('', '_blank');
    try {
      const before = action(provider, queries[provider].data);
      if (before.kind === 'check') {
        if (provider === 'stripe') await client.revokeStripe(before.version, true);
        else await client.revokePayPal(before.version, true);
        const after = action(provider, (await queries[provider].refetch()).data);
        if (client.scope.signal.aborted || after.kind !== 'link') return;
      }
      const start = () => {
        const attempt =
          retry.current[provider] ??
          (provider === 'stripe'
            ? client.prepareStripeExisting()
            : client.preparePayPal(null, consent));
        retry.current[provider] = attempt;
        return attempt.flow === 'stripeExisting'
          ? client.connectExistingStripe(attempt)
          : client.onboardPayPal(attempt);
      };
      let result;
      try {
        result = await start();
      } catch (error) {
        // A PayPal setup begun in an earlier sign-in is checked and restarted once,
        // as Start over PayPal does in payout settings.
        if (
          provider !== 'paypal' ||
          !(error instanceof ReceivingError) ||
          error.problem.code !== 'SETUP_SESSION_MISMATCH'
        )
          throw error;
        delete retry.current.paypal;
        const version = (await queries.paypal.refetch()).data?.status.version;
        if (version == null) throw error;
        await client.revokePayPal(version, true);
        await queries.paypal.refetch();
        if (client.scope.signal.aborted) return;
        result = await start();
      }
      if (client.scope.signal.aborted) return;
      delete retry.current[provider];
      if (result.kind === 'redirect') {
        if (tab && !tab.closed) {
          tab.opener = null;
          tab.location.href = result.url;
          tab = null;
          awaiting.current = provider;
          setHandedOff(provider);
          return;
        }
        // No new tab allowed: continue in this one and come back to the wizard.
        leaving = true;
        onProviderHandoff();
        window.location.assign(result.url);
        return;
      }
      await queries[provider].refetch();
    } catch (error) {
      if (client.scope.signal.aborted) return;
      if (!receivingUncertain(error)) delete retry.current[provider];
      setProblem({ provider, text: receivingMessage(error, true) });
      if (!receivingUncertain(error)) await queries[provider].refetch();
    } finally {
      tab?.close();
      if (!leaving && !client.scope.signal.aborted) setWorking(null);
    }
  }

  return (
    <>
      <p className="wizard__payout-note">
        Already have Stripe or PayPal? Link it here. To create a new account through Darve, skip
        this step and use payout settings later.
      </p>
      <div className="wizard__providers">
        {(['stripe', 'paypal'] as const).map((provider) => {
          const query = queries[provider];
          const name = providerName[provider];
          const next = query.isError ? { kind: 'manage' as const } : action(provider, query.data);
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
              <div key={provider} className="wizard__provider">
                <NavigationLink
                  className="wizard__btn wizard__btn--secondary wizard__btn--block"
                  to="/account/payments"
                >
                  {marks[provider]}
                  Link {name} account
                </NavigationLink>
                <p className="wizard__payout-note">
                  This {name} account needs a step in payout settings.
                </p>
              </div>
            );
          const linkable = next.kind === 'link' || next.kind === 'check';
          const consentOpen = provider === 'paypal' && linkable && asking;
          return (
            <div key={provider} className="wizard__provider">
              <button
                type="button"
                className="wizard__btn wizard__btn--secondary wizard__btn--block"
                disabled={!linkable || !!working}
                aria-busy={
                  next.kind === 'loading' || working === provider || checkingNow === provider
                }
                aria-expanded={provider === 'paypal' && linkable ? consentOpen : undefined}
                onClick={() =>
                  provider === 'paypal' ? setAsking((open) => !open) : void link(provider)
                }
              >
                {marks[provider]}
                {next.kind === 'unavailable' ? name + ' unavailable' : 'Link ' + name + ' account'}
              </button>
              {consentOpen ? (
                <div className="wizard__consent">
                  <label className="wizard__check wizard__check--small">
                    <input
                      type="checkbox"
                      checked={consent}
                      disabled={!!working}
                      onChange={(event) => setConsent(event.target.checked)}
                    />
                    <span>
                      I consent to sharing the information required for PayPal seller setup.
                    </span>
                  </label>
                  <button
                    type="button"
                    className="wizard__btn wizard__btn--primary wizard__btn--block"
                    disabled={!consent || !!working}
                    aria-busy={working === provider}
                    onClick={() => void link(provider)}
                  >
                    Continue to PayPal
                  </button>
                </div>
              ) : null}
              {checkingNow === provider && !problem ? (
                <p className="wizard__overlay-status" role="status">
                  Checking your {name} account…
                </p>
              ) : handedOff === provider && !problem ? (
                <p className="wizard__overlay-status" role="status">
                  {name} opened in a new tab. Finish there, then come back here: this page checks
                  the result by itself.
                </p>
              ) : null}
              {provider === 'stripe' && linkNotice && !problem ? (
                <p className="wizard__overlay-status" role="status">
                  {linkNotice}
                </p>
              ) : null}
              {problem?.provider === provider ? (
                <p className="wizard__overlay-status" role="alert">
                  {problem.text}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>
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
