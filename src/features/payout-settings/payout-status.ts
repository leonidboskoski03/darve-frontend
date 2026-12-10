import type { Provider, Receiving } from './model';

type Status = Receiving['data'];

/** One provider as the page currently understands it. */
export type ProviderReading = {
  provider: Provider;
  /** Null while unknown (loading, checking or unreadable). */
  status: Status | null;
  /** The provider's verification ran out on this device's clock. */
  expired: boolean;
};

export type StepState = 'done' | 'current' | 'todo' | 'blocked';
export type Step = { key: 'connect' | 'details' | 'verify'; label: string; state: StepState };

const disconnected = (state: Status['state']) =>
  state === 'not_connected' || state === 'revoked' || state === 'unconfigured';

function needsDetails(status: Status) {
  return (
    status.state === 'pending' ||
    status.state === 'restricted' ||
    ('onboardingRequired' in status && status.onboardingRequired === true)
  );
}

/**
 * The provider has an account bound to Darve. A started but unfinished link ("pending" with no
 * account yet) is not one: the creator may only have opened the provider's page.
 */
export function hasAccount(status: Status) {
  return !!status.accountLabel || ['restricted', 'ready', 'unavailable'].includes(status.state);
}

/**
 * Darve can ask the provider about this account right now. Stripe only knows an account once it
 * is bound; PayPal looks a started setup up by its tracking reference, so a pending one counts.
 */
export function liveCheckable(provider: Provider, status: Status) {
  return provider === 'paypal'
    ? !disconnected(status.state) && status.state !== 'reconciliation_required'
    : hasAccount(status);
}

/** Ready means the provider confirmed receiving and that confirmation is still current. */
export function receivingReady({ status, expired }: ProviderReading) {
  return !!status && status.state === 'ready' && !expired;
}

/** Link the account → finish details at the provider → the provider confirms receiving. */
export function providerSteps({ provider, status, expired }: ProviderReading): Step[] {
  const name = provider === 'stripe' ? 'Stripe' : 'PayPal';
  // Done steps say what happened; open ones say what to do.
  const label = (key: Step['key'], done = false) =>
    ({
      connect: done ? `${name} account linked` : `Link your ${name} account`,
      details: done ? `Details finished at ${name}` : `Finish your details at ${name}`,
      verify: done ? `Receiving confirmed by ${name}` : 'Ready to receive',
    })[key];
  if (!status)
    return (['connect', 'details', 'verify'] as const).map((key) => ({
      key,
      label: label(key),
      state: 'todo',
    }));
  if (status.state === 'unconfigured')
    return (['connect', 'details', 'verify'] as const).map((key) => ({
      key,
      label: label(key),
      state: 'blocked',
    }));
  const connected = hasAccount(status);
  const details = connected && !needsDetails(status);
  const verified = details && status.state === 'ready' && !expired;
  return [
    { key: 'connect', label: label('connect', connected), state: connected ? 'done' : 'current' },
    {
      key: 'details',
      label: label('details', details),
      state: details ? 'done' : connected ? 'current' : 'todo',
    },
    {
      key: 'verify',
      label: label('verify', verified),
      state: verified ? 'done' : details ? 'current' : 'todo',
    },
  ];
}

export type Overview = {
  tone: 'success' | 'warning' | 'neutral' | 'danger';
  title: string;
  detail: string;
};

/** One headline for the whole page, from every provider's current reading. */
export function payoutOverview(readings: ProviderReading[]): Overview | null {
  if (readings.some((reading) => !reading.status)) return null;
  const ready = readings.filter(receivingReady);
  const names = (list: ProviderReading[]) =>
    list.map((reading) => (reading.provider === 'stripe' ? 'Stripe' : 'PayPal')).join(' and ');
  const attention = readings.filter(
    (reading) => !receivingReady(reading) && reading.status && !disconnected(reading.status.state),
  );
  if (ready.length)
    return {
      tone: 'success',
      title: 'Ready to receive contributions',
      detail:
        `${names(ready)} confirmed receiving.` +
        (attention.length ? ` ${names(attention)} still needs attention.` : ''),
    };
  if (attention.length)
    return {
      tone: 'warning',
      title: 'Action needed before you can receive',
      detail: `Finish the next step for ${names(attention)} below.`,
    };
  if (readings.every((reading) => reading.status!.state === 'unconfigured'))
    return {
      tone: 'danger',
      title: 'Payouts are not available here',
      detail: 'This environment has no payment provider configured yet.',
    };
  return {
    tone: 'neutral',
    title: 'Connect a payout account',
    detail: 'Link Stripe or PayPal so viewer contributions can reach you.',
  };
}

/** A connection exists with the provider (whatever its verification state). */
export function linked(state: Status['state']) {
  return !disconnected(state);
}

/** Each provider's own dashboard, in test mode while receiving runs in the test environment. */
export const providerDashboard = {
  stripe: 'https://dashboard.stripe.com/test/dashboard',
  paypal: 'https://www.sandbox.paypal.com/myaccount/summary',
} as const;

const regions =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl
    ? new Intl.DisplayNames(['en'], { type: 'region' })
    : null;

/** "PL" → "Poland"; unknown codes stay as they are. */
export function countryName(code: string | null) {
  if (!code) return null;
  try {
    return regions?.of(code) ?? code;
  } catch {
    return code;
  }
}
