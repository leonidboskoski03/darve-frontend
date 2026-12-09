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

/** Ready means the provider confirmed receiving and that confirmation is still current. */
export function receivingReady({ status, expired }: ProviderReading) {
  return !!status && status.state === 'ready' && !expired;
}

/** Connect → finish details at the provider → receiving verified by Darve. */
export function providerSteps({ provider, status, expired }: ProviderReading): Step[] {
  const name = provider === 'stripe' ? 'Stripe' : 'PayPal';
  const labels = {
    connect: 'Account connected',
    details: `Details complete at ${name}`,
    verify: 'Receiving verified',
  };
  if (!status)
    return (['connect', 'details', 'verify'] as const).map((key) => ({
      key,
      label: labels[key],
      state: 'todo',
    }));
  if (status.state === 'unconfigured')
    return (['connect', 'details', 'verify'] as const).map((key) => ({
      key,
      label: labels[key],
      state: 'blocked',
    }));
  const connected = !disconnected(status.state);
  const details = connected && !needsDetails(status);
  const verified = details && status.state === 'ready' && !expired;
  return [
    { key: 'connect', label: labels.connect, state: connected ? 'done' : 'current' },
    {
      key: 'details',
      label: labels.details,
      state: details ? 'done' : connected ? 'current' : 'todo',
    },
    {
      key: 'verify',
      label: labels.verify,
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

/** 'just now', '2 min ago', '3 h ago', '2 days ago'. */
export function timeAgo(then: number, now: number) {
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (!Number.isFinite(seconds) || seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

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
