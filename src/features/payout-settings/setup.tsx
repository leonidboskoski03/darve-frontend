import { useId, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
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
type Handoff = { url: string; deadline: number | null };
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

export function SetupReview({
  client,
  flow,
  country: existingCountry,
  open,
  allowed,
  onClose,
  recheck,
  onProviderHandoff,
  closeLabel = 'Back to settings',
}: {
  client: Client;
  flow: Flow;
  country: string | null;
  open: boolean;
  allowed: boolean;
  onClose: (retain: boolean) => void;
  recheck: () => Promise<unknown>;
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
  const close = () => {
    if (!busy) onClose(uncertain);
  };

  async function submit() {
    if (busy || (attempt ? !uncertain : !ready || !allowed)) return;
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
      if (client.scope.signal.aborted) return;
      setUncertain(false);
      if (result.kind === 'redirect') {
        setHandoff({
          url: result.url,
          deadline: 'expiresAt' in result ? Date.parse(result.expiresAt) : null,
        });
      } else {
        setNotice(
          'state' in result && result.state === 'already_connected'
            ? 'Stripe already has a connection. Check the current receiving status.'
            : 'There is no new provider link. Check the current receiving status before taking another action.',
        );
      }
      await recheck();
    } catch (error) {
      if (client.scope.signal.aborted) return;
      const unknown = receivingUncertain(error);
      setUncertain(unknown);
      setProblem(receivingMessage(error, true));
      if (!unknown) await recheck();
    } finally {
      if (!client.scope.signal.aborted) setBusy(false);
    }
  }
  const title =
    flow === 'stripeExisting'
      ? 'Connect an existing Stripe account'
      : flow === 'stripe'
        ? existingCountry
          ? 'Continue Stripe onboarding'
          : 'Set up a Stripe test account'
        : existingCountry
          ? 'Continue PayPal seller setup'
          : 'Connect a PayPal sandbox seller';

  return (
    <Dialog
      open={open}
      title={title}
      description={
        asksCountry
          ? 'Choose the country of your Stripe account. This setup uses the test environment.'
          : 'This setup uses the test environment.'
      }
      onDismiss={close}
    >
      <form
        className="payout-review"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {asksCountry ? (
          <div className="payout-country">
            <span id={countryLabel}>Country</span>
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
            <span className="payout-hint">
              Stripe sets this once and it can't be changed later.
            </span>
          </div>
        ) : null}
        {asksConsent ? (
          <label className="payout-check">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !!attempt}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>I consent to sharing the information required for PayPal seller setup.</span>
          </label>
        ) : null}
        {problem ? <p role="alert">{problem}</p> : null}
        {notice ? <p role="status">{notice}</p> : null}
        {!allowed && !attempt ? (
          <p role="status">The account status changed. Close this review and check the account.</p>
        ) : null}
        {handoff ? (
          expired ? (
            <p role="status">
              This provider link expired. Close this review and check current status.
            </p>
          ) : (
            <p>
              Continue on {provider} to complete setup. When you return, Darve reads your current
              status.
            </p>
          )
        ) : null}
        <div className="payout-actions">
          {!attempt || uncertain ? (
            <Button type="submit" busy={busy} disabled={!attempt && (!allowed || !ready)}>
              {uncertain ? 'Retry same setup' : 'Confirm setup'}
            </Button>
          ) : null}
          {handoff && !expired ? (
            <a
              className="ds-control ds-control--primary"
              href={handoff.url}
              referrerPolicy="no-referrer"
              onClick={(event) => {
                if (
                  client.scope.signal.aborted ||
                  (handoff.deadline !== null && Date.now() >= handoff.deadline)
                ) {
                  event.preventDefault();
                  return;
                }
                onProviderHandoff?.();
              }}
            >
              Continue to {provider} <ArrowUpRight size={16} aria-hidden="true" />
            </a>
          ) : null}
          {attempt && !handoff ? (
            <Button tone="secondary" disabled={busy} onClick={() => void recheck()}>
              Check current status
            </Button>
          ) : null}
          <Button tone="quiet" disabled={busy} onClick={close}>
            {closeLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
