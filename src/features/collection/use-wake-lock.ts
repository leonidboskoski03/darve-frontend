import { useEffect } from 'react';
import { acquireScreenWakeLock } from '@/shared/device-presence';

/** Keep the screen awake while a dashboard collection is live. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const handle = acquireScreenWakeLock();
    return () => {
      void handle.release();
    };
  }, [active]);
}
