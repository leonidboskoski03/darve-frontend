const key = 'darve-wizard-payout-return';
export const setupPayoutPath = '/wizard?step=payouts';

export function rememberSetupPayoutReturn(pending: boolean) {
  try {
    if (pending) sessionStorage.setItem(key, '1');
    else sessionStorage.removeItem(key);
  } catch {
    // Provider setup also works when tab storage is unavailable.
  }
}

export function hasSetupPayoutReturn() {
  try {
    return sessionStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}
