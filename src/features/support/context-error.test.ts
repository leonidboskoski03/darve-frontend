import { expect, it } from 'vitest';
import { failure } from '@/services/api/index';
import { SupportError } from '@/services/support/index';
import { errorCopy } from './model';

it('shows duplicate attachment copy only for the context add conflict', () => {
  const duplicate = new SupportError(failure('http', 'CONFLICT', 409));
  const stale = new SupportError(failure('http', 'STALE_VERSION', 409));
  const copy = 'This item is already linked to the conversation.';
  expect(errorCopy(duplicate, true)).toBe(copy);
  expect(errorCopy(duplicate)).not.toBe(copy);
  expect(errorCopy(duplicate)).not.toContain('The conversation changed');
  expect(errorCopy(stale, true)).toContain('The conversation changed');
});
