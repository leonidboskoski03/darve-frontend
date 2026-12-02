const MOBILE_REMOTE_TIP_KEY = 'darve.mobile-remote-tip.dismissed';

export function isMobileRemoteTipDismissed(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(MOBILE_REMOTE_TIP_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissMobileRemoteTip(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MOBILE_REMOTE_TIP_KEY, '1');
  } catch {
    /* ignore quota / private mode */
  }
}
