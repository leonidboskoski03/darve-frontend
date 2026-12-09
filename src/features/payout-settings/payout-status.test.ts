import { describe, expect, it } from 'vitest';
import type { Receiving } from './model';
import {
  countryName,
  payoutOverview,
  providerSteps,
  timeLeft,
  validityLeft,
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
    expect(states(reading('stripe', status('pending')))).toEqual(['done', 'current', 'todo']);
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

  it('measures how much verification time is left', () => {
    const observed = '2026-12-09T18:00:00Z';
    const until = '2026-12-09T18:10:00Z';
    const deadline = Date.parse(until);
    expect(validityLeft(observed, until, deadline, deadline - 300_000)).toBeCloseTo(0.5);
    expect(validityLeft(observed, until, deadline, deadline + 1)).toBe(0);
    expect(validityLeft(null, until, deadline, deadline)).toBeNull();
    expect(timeLeft(30_000)).toBe('under a minute');
    expect(timeLeft(9 * 60_000 + 5_000)).toBe('9 min');
    expect(timeLeft(65 * 60_000)).toBe('1 h 5 min');
  });

  it('names countries', () => {
    expect(countryName('PL')).toBe('Poland');
    expect(countryName(null)).toBeNull();
  });
});
