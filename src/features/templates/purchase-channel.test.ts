import { expect, it } from 'vitest';
import { readPurchaseReturn } from './purchase-channel';

it('accepts only a purchase id and outcome from the checkout tab', () => {
  const id = '0f5c2a8e-2b1f-4c3a-9d1e-1a2b3c4d5e6f';
  expect(readPurchaseReturn({ id, outcome: 'success' })).toEqual({ id, outcome: 'success' });
  expect(readPurchaseReturn({ id, outcome: 'cancel', extra: 1 })).toEqual({
    id,
    outcome: 'cancel',
  });
  expect(readPurchaseReturn({ id: 'x', outcome: 'success' })).toBeNull();
  expect(readPurchaseReturn({ id, outcome: 'paid' })).toBeNull();
  expect(readPurchaseReturn('nope')).toBeNull();
});
