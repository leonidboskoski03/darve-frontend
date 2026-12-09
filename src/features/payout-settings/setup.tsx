import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, ExternalLink } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { Checkbox } from '@/design-system/checkbox';
import { PayoutNotice } from './notice';
import { SearchSelect } from '@/design-system/search-select';
import { receivingUncertain, type ReceivingAttempt } from '@/services/receiving/index';
import {
  flowProvider,
  providerName,
  receivingMessage,
  useExpired,
  type Client,
  type Flow,
} from './model';
import { likelyStripeCountry, stripeCountryOptions } from './stripe-countries';

type Attempt = { [F in Flow]: ReceivingAttempt<F> }[Flow];
/** The provider page Darve handed the creator to, and whether the browser let the tab open. */
type Handoff = { url: string; deadline: number | null; opened: boolean };
function start(client: Client, attempt: Attempt) {
  switch (attempt.flow) {
    case 'stripe':
      return client.onboardStripe(attempt);
    case 'stripeExisting':
      return client.connectExistingStripe(attempt);
    case 'paypal':
      return client.onboardPayPal(attempt);
  }
}

/** Title and one line of explanation for each way into a provider. */
function copy(flow: Flow, resuming: boolean) {
  if (flow === 'stripeExisting')
    return {
      title: 'Connect your Stripe account',
      lead: 'Sign in to Stripe and allow Darve to send challenge payments to your account.',
    };
  if (flow === 'stripe')
    return resuming
      ? {
          title: 'Finish your Stripe setup',
          lead: 'Stripe still needs a few details before you can receive payments.',
        }
      : {
          title: 'Create a Stripe account',
          lead: 'Stripe sets up your account for you. It takes a few minutes — keep your ID and bank details close.',
        };
  return resuming
    ? {
        title: 'Finish your PayPal setup',
        lead: 'PayPal still needs a few steps before you can receive payments.',
      }
    : {
        title: 'Connect PayPal',
        lead: 'Sign in to PayPal and link your business account to Darve.',
      };
}

/**
 * One step into a provider: the creator confirms, and the provider's page opens in a new tab.
 * The tab opens on the click itself (so the browser allows it) and is pointed at the provider
 * once Darve has the link; this page stays open and checks the account when the creator returns.
 */
export function SetupReview({
  client,
  flow,
  country: existingCountry,
  open,
  allowed,
  onClose,
  recheck,
  onReturn,
  onProviderHandoff,
  closeLabel = 'Cancel',
}: {
  client: Client;
  flow: Flow;
  country: string | null;
  open: boolean;
  allowed: boolean;
  onClose: (retain: boolean) => void;
  recheck: () => Promise<unknown>;
  /** The creator came back to this page (or said they are done) after the provider tab opened. */
  onReturn?: (() => void) | undefined;
  onProviderHandoff?: (() => void) | undefined;
  closeLabel?: string;
}) {
  // Only a new Stripe account needs the country up front: Stripe fixes it at creation.
  // Linking an account or PayPal setup takes the country from the provider.
  const asksCountry = flow === 'stripe' && !existingCountry;
  const asksConsent = flow === 'paypal';
  const countryLabel = useId();
  const [country, setCountry] = useState(existingCountry ?? likelyStripeCountry());
  const [confirmed, setConfirmed] = useState(false);
  const ready = (!asksConsent || confirmed) && (!asksCountry || /^[A-Z]{2}$/.test(country));
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [problem, setProblem] = useState('');
  const [uncertain, setUncertain] = useState(false);
  const provider = providerName[flowProvider(flow)];
  const expired = useExpired(handoff?.deadline ?? null);
  const { title, lead } = copy(flow, !!existingCountry);
  const close = () => {
    if (!busy) onClose(uncertain);
  };

  // Coming back from the provider tab is the signal to check the account.
  const returned = useRef(onReturn);
  useEffect(() => {
    returned.current = onReturn;
  }, [onReturn]);
  const waiting = !!handoff?.opened;
  useEffect(() => {
    if (!waiting) return;
    const back = () => {
      if (!document.hidden) returned.current?.();
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [waiting]);

  async function submit() {
    if (busy || (attempt ? !uncertain : !ready || !allowed)) return;
    // Open the tab now, while the click still counts; the provider link arrives a moment later.
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
      tab.document.title = `Opening ${provider}…`;
    }
    setBusy(true);
    setProblem('');
    try {
      const reviewed =
        attempt ??
        (flow === 'paypal'
          ? client.preparePayPal(existingCountry, confirmed)
          : flow === 'stripe'
            ? client.prepareStripe(country)
            : client.prepareStripeExisting(existingCountry));
      setAttempt(reviewed);
      const result = await start(client, reviewed);
      if (client.scope.signal.aborted) {
        tab?.close();
        return;
      }
      setUncertain(false);
      if (result.kind === 'redirect') {
        if (tab) tab.location.replace(result.url);
        setHandoff({
          url: result.url,
          deadline: 'expiresAt' in result ? Date.parse(result.expiresAt) : null,
          opened: !!tab,
        });
        if (tab) onProviderHandoff?.();
      } else {
        tab?.close();
        setNotice(
          'state' in result && result.state === 'already_connected'
            ? 'Your Stripe account is already linked.'
            : `${provider} has nothing more to set up right now.`,
        );
      }
      await recheck();
    } catch (error) {
      tab?.close();
      if (client.scope.signal.aborted) return;
      const unknown = receivingUncertain(error);
      setUncertain(unknown);
      // A clear refusal started nothing, so the next click may start fresh.
      if (!unknown) setAttempt(null);
      setProblem(receivingMessage(error, true));
      if (!unknown) await recheck();
    } finally {
      if (!client.scope.signal.aborted) setBusy(false);
    }
  }

  const providerLink = (label: string, primary: boolean) =>
    handoff && !expired ? (
      <a
        className={primary ? 'ds-control ds-control--primary' : 'ds-control ds-control--quiet'}
        href={handoff.url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        onClick={(event) => {
          if (
            client.scope.signal.aborted ||
            (handoff.deadline !== null && Date.now() >= handoff.deadline)
          ) {
            event.preventDefault();
            return;
          }
          if (!handoff.opened) {
            setHandoff({ ...handoff, opened: true });
            onProviderHandoff?.();
          }
        }}
      >
        {label} <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    ) : null;

  return (
    <Dialog
      open={open}
      title={waiting ? `Finish in the ${provider} tab` : title}
      {...(waiting
        ? {
            description:
              'Come back here when you’re done — Darve checks your account automatically.',
          }
        : handoff
          ? {}
          : { description: lead })}
      onDismiss={close}
    >
      {handoff ? (
        <div className="payout-review">
          {waiting ? (
            <div className="payout-handoff" role="status">
              <span className="payout-handoff__icon" aria-hidden="true">
                <ExternalLink size={20} />
              </span>
              <p>
                {expired
                  ? `This ${provider} link has expired. Close this and start again from the card.`
                  : `${provider} is open in a new tab. You can close that tab when you’re finished.`}
              </p>
            </div>
          ) : (
            <PayoutNotice>
              Your browser didn’t open a new tab. Use the button below to open {provider}.
            </PayoutNotice>
          )}
          <div className="payout-actions">
            {waiting ? (
              <>
                <Button onClick={() => (onReturn ? onReturn() : close())}>I’m done</Button>
                {providerLink(`Open ${provider} again`, false)}
              </>
            ) : (
              <>
                {providerLink(`Open ${provider}`, true)}
                <Button tone="quiet" onClick={close}>
                  {closeLabel}
                </Button>
              </>
            )}
          </div>
        </div>
      ) : (
        <form
          className="payout-review"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {asksCountry ? (
            <div className="payout-country">
              <span id={countryLabel}>Where do you live?</span>
              <SearchSelect
                value={country}
                options={stripeCountryOptions()}
                onChange={setCountry}
                disabled={busy || !!attempt}
                placeholder="Choose your country"
                searchLabel="Search countries"
                emptyLabel="Stripe doesn't support that country"
                aria-labelledby={countryLabel}
              />
              <span className="payout-hint">Stripe can’t change this later.</span>
            </div>
          ) : null}
          {asksConsent ? (
            <Checkbox card checked={confirmed} disabled={busy || !!attempt} onChange={setConfirmed}>
              I agree that Darve shares the details PayPal needs to link my account.
            </Checkbox>
          ) : null}
          {problem ? <PayoutNotice alert>{problem}</PayoutNotice> : null}
          {notice ? <PayoutNotice>{notice}</PayoutNotice> : null}
          {!allowed && !attempt ? (
            <PayoutNotice>This account just changed. Close this and check the card.</PayoutNotice>
          ) : null}
          <div className="payout-actions">
            {notice ? (
              <Button onClick={close}>Close</Button>
            ) : (
              <>
                <Button type="submit" busy={busy} disabled={!attempt && (!allowed || !ready)}>
                  {busy
                    ? `Opening ${provider}…`
                    : uncertain
                      ? 'Try again'
                      : `Continue to ${provider}`}
                  {busy ? null : <ArrowUpRight size={16} aria-hidden="true" />}
                </Button>
                <Button tone="quiet" disabled={busy} onClick={close}>
                  {closeLabel}
                </Button>
              </>
            )}
          </div>
        </form>
      )}
    </Dialog>
  );
}
