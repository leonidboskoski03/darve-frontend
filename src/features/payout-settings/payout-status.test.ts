import { timeAgo } from '@/shared/creator-time';
import { describe, expect, it } from 'vitest';
import type { Receiving } from './model';
import {
  countryName,
  payoutOverview,
  providerSteps,
  linked,
  type ProviderReading,
} from './payout-status';

const status = (state: Receiving['data']['state'], extra: object = {}) =>
  ({
    environment: 'test',
    state,
    version: 1,
    country: 'PL',
    currencies: ['EUR'],
    observedAt: null,
    validUntil: null,
    ...extra,
  }) as Receiving['data'];
const reading = (
  provider: 'stripe' | 'paypal',
  value: Receiving['data'] | null,
  expired = false,
): ProviderReading => ({ provider, status: value, expired });
const states = (value: ProviderReading) => providerSteps(value).map((step) => step.state);

describe('payout status', () => {
  it('walks connect, provider details and verification', () => {
    expect(states(reading('stripe', status('not_connected')))).toEqual(['current', 'todo', 'todo']);
    // A started link is not a linked account: the creator may only have opened the provider.
    expect(states(reading('stripe', status('pending')))).toEqual(['current', 'todo', 'todo']);
    expect(states(reading('stripe', status('pending', { accountLabel: 'acct_…4F2a' })))).toEqual([
      'done',
      'current',
      'todo',
    ]);
    expect(states(reading('stripe', status('unavailable', { onboardingRequired: true })))).toEqual([
      'done',
      'current',
      'todo',
    ]);
    expect(states(reading('stripe', status('unavailable')))).toEqual(['done', 'done', 'current']);
    expect(states(reading('paypal', status('ready')))).toEqual(['done', 'done', 'done']);
    expect(states(reading('paypal', status('ready'), true))).toEqual(['done', 'done', 'current']);
    expect(states(reading('paypal', status('unconfigured')))).toEqual([
      'blocked',
      'blocked',
      'blocked',
    ]);
  });

  it('sums the page up from every provider', () => {
    expect(
      payoutOverview([reading('stripe', null), reading('paypal', status('ready'))]),
    ).toBeNull();
    expect(
      payoutOverview([reading('stripe', status('ready')), reading('paypal', status('pending'))]),
    ).toMatchObject({
      tone: 'success',
      detail: 'Stripe confirmed receiving. PayPal still needs attention.',
    });
    expect(
      payoutOverview([
        reading('stripe', status('ready'), true),
        reading('paypal', status('revoked')),
      ])?.tone,
    ).toBe('warning');
    expect(
      payoutOverview([
        reading('stripe', status('not_connected')),
        reading('paypal', status('revoked')),
      ])?.tone,
    ).toBe('neutral');
    expect(
      payoutOverview([
        reading('stripe', status('unconfigured')),
        reading('paypal', status('unconfigured')),
      ])?.tone,
    ).toBe('danger');
  });

  it('says how long ago the provider was checked', () => {
    const now = Date.parse('2026-12-09T20:00:00Z');
    expect(timeAgo(now - 10_000, now)).toBe('just now');
    expect(timeAgo(now - 2 * 60_000, now)).toBe('2 min ago');
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(timeAgo(now - 26 * 3_600_000, now)).toBe('yesterday');
    expect(timeAgo(now + 5_000, now)).toBe('just now');
  });

  it('treats any provider connection as linked', () => {
    expect(linked('pending')).toBe(true);
    expect(linked('ready')).toBe(true);
    expect(linked('revoked')).toBe(false);
    expect(linked('not_connected')).toBe(false);
  });

  it('names countries', () => {
    expect(countryName('PL')).toBe('Poland');
    expect(countryName(null)).toBeNull();
  });
});
