import {
  DONOR_NAME_MAX,
  DonorNameSchema,
  donorNameBlocked,
  normalizeDonorName,
} from '@/services/contracts/index';

export const donorNameMax = DONOR_NAME_MAX;
export type DonorNameCheck =
  { state: 'empty' } | { state: 'ok'; name: string } | { state: 'invalid'; message: string };

/** The same rule the server applies; empty means the contribution stays anonymous. */
export function checkDonorName(text: string): DonorNameCheck {
  const name = normalizeDonorName(text);
  if (!name) return { state: 'empty' };
  const parsed = DonorNameSchema.safeParse(name);
  if (parsed.success) return { state: 'ok', name: parsed.data };
  if (name.length > DONOR_NAME_MAX)
    return { state: 'invalid', message: `Use ${DONOR_NAME_MAX} characters or fewer.` };
  if (donorNameBlocked(name)) return { state: 'invalid', message: 'Choose a different name.' };
  return {
    state: 'invalid',
    message: 'Use letters, numbers, spaces, dots, dashes or underscores only.',
  };
}
