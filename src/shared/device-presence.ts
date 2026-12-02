/** Screen Wake Lock + light haptics. Feature-detected; safe no-ops when unavailable. */

export function acquireScreenWakeLock(): { release: () => Promise<void> } {
  let lock: WakeLockSentinel | null = null;
  let released = false;

  const request = async () => {
    if (released) return;
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => {
        lock = null;
      });
    } catch {
      /* Unsupported, denied, or battery saver — ignore. */
    }
  };

  void request();

  const onVisible = () => {
    if (document.visibilityState === 'visible' && !released && !lock) void request();
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisible);
  }

  return {
    release: async () => {
      released = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisible);
      }
      try {
        await lock?.release();
      } catch {
        /* ignore */
      }
      lock = null;
    },
  };
}

export function pulseHaptic(pattern: number | number[] = 12) {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}
