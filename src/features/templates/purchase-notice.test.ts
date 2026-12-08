import { describe, expect, it } from 'vitest';
import { euroAmount } from '@/services/templates/index';
import { purchaseNotice } from './shop-model';

describe('B15-08 card purchases (test mode)', () => {
  it('formats euro prices from cents', () => {
    expect(euroAmount('799')).toBe('€7.99');
    expect(euroAmount('1199')).toBe('€11.99');
  });
  it('only reports ownership the backend settled', () => {
    expect(purchaseNotice('success', undefined, false, false, 'Glass')).toMatchObject({
      title: 'Verifying payment…',
      message: null,
      finished: false,
    });
    expect(purchaseNotice('success', 'open', false, false, 'Glass').finished).toBe(false);
    expect(purchaseNotice('success', 'open', false, true, 'Glass')).toMatchObject({
      finished: true,
      tone: 'info',
    });
    expect(purchaseNotice('success', 'paid', false, false, 'Glass')).toMatchObject({
      tone: 'success',
      title: 'Payment received',
    });
    expect(purchaseNotice('success', 'paid', false, false, 'Glass').message).toContain(
      'Glass is yours',
    );
    expect(purchaseNotice('success', 'paid_unfulfilled', false, false, 'Glass').tone).toBe('error');
    expect(purchaseNotice('cancel', 'open', false, false, 'Glass')).toMatchObject({
      title: 'Payment cancelled',
      message: 'Nothing was charged.',
    });
    expect(purchaseNotice('success', 'expired', false, false, 'Glass').message).toMatch(
      /Nothing was charged/,
    );
    expect(purchaseNotice('success', undefined, true, false, 'Glass').tone).toBe('error');
  });
});
