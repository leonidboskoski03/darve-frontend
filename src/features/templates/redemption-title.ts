import type { RedemptionState } from '@/services/templates/index';

/** Heading for the current redemption step; dialogs use it as their title. */
export function redemptionTitle(state: RedemptionState) {
  if (state.phase === 'confirmed') return 'Ownership verified';
  if (state.phase === 'rejected')
    return state.error?.code === 'PRICE_CHANGED'
      ? 'Price changed — review again'
      : 'Redemption was not completed';
  return state.phase === 'pending'
    ? 'Ownership verification pending'
    : state.phase === 'uncertain'
      ? 'Redemption result unconfirmed'
      : state.phase === 'sending'
        ? 'Submitting redemption…'
        : 'Review redemption';
}
