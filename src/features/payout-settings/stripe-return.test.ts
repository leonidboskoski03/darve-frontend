import { expect, it } from 'vitest';
import { stripeReturnNotice } from './stripe-return';

it('explains each unfinished Stripe link return and ignores other hashes', () => {
  expect(stripeReturnNotice('#stripe-account-in-use')).toMatch(/already linked to another Darve/);
  expect(stripeReturnNotice('#stripe-account-ineligible')).toMatch(/can't accept payments yet/);
  expect(stripeReturnNotice('#stripe-link-failed')).toMatch(/didn't finish/);
  expect(stripeReturnNotice('')).toBeNull();
  expect(stripeReturnNotice('#other')).toBeNull();
});
