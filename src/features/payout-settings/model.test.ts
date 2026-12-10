import { describe, expect, it } from 'vitest';
import { failure } from '@/services/api/index';
import { ReceivingError } from '@/services/receiving/index';
import { receivingMessage } from './model';

describe('receiving error copy', () => {
  it('prioritizes HTTP rate limiting over provider setup and conflict errors', () => {
    const limited = new ReceivingError(failure('http', 'CONFLICT', 429));
    expect(receivingMessage(limited, true)).toBe('Too many attempts — wait a minute.');
    expect(receivingMessage(limited)).toBe('Too many attempts — wait a minute.');
  });
  it('points a PayPal setup session conflict to Start again in the card', () => {
    const conflict = new ReceivingError(failure('http', 'SETUP_SESSION_MISMATCH', 409));
    expect(receivingMessage(conflict, true)).toContain('Press Start again on the PayPal card');
  });
  it('explains a PayPal account that already receives for another Darve account', () => {
    const owned = new ReceivingError(failure('http', 'ACCOUNT_IN_USE', 409));
    expect(receivingMessage(owned, true)).toBe(
      'This PayPal account is already linked to a different Darve account. Sign out of PayPal, then connect another PayPal account.',
    );
  });
});
