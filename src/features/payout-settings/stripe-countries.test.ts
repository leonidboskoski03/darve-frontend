import { expect, it } from 'vitest';
import {
  likelyStripeCountry,
  stripeAccountCountries,
  stripeCountryOptions,
} from './stripe-countries';

it('lists Stripe account countries by English name', () => {
  const options = stripeCountryOptions();
  expect(options).toHaveLength(stripeAccountCountries.length);
  expect(options.find((o) => o.value === 'PL')?.label).toBe('Poland');
  expect(options.map((o) => o.label)).toEqual(
    [...options.map((o) => o.label)].sort((a, b) => a.localeCompare(b, 'en')),
  );
});

it('preselects only an explicit, supported browser region', () => {
  expect(likelyStripeCountry(['pl-PL', 'en'])).toBe('PL');
  expect(likelyStripeCountry(['en', 'en-RS', 'de-DE'])).toBe('DE');
  expect(likelyStripeCountry(['en'])).toBe('');
  expect(likelyStripeCountry(['not a tag'])).toBe('');
});
