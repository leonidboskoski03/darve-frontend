import { expect, it } from 'vitest';
import { failure } from '@/services/api/index';
import { StaffSupportError } from '@/services/staff-support/index';
import { staffError } from './error';

it('shows duplicate attachment copy only for the context add conflict', () => {
  const duplicate = new StaffSupportError(failure('http', 'CONFLICT', 409));
  const stale = new StaffSupportError(failure('http', 'STALE_VERSION', 409));
  const copy = 'This item is already attached to the ticket';
  expect(staffError(duplicate, true)).toBe(copy);
  expect(staffError(duplicate)).not.toBe(copy);
  expect(staffError(duplicate)).not.toContain('This work changed');
  expect(staffError(stale, true)).toContain('This work changed');
});
