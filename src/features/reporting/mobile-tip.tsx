import { useState } from 'react';
import {
  dismissMobileRemoteTip,
  isMobileRemoteTipDismissed,
} from '@/services/ui-preferences/index';

/** First-visit mobile tip for live remote. Presentation only. */
export function MobileRemoteTip() {
  const [open, setOpen] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (!window.matchMedia('(max-width: 52rem)').matches) return false;
    return !isMobileRemoteTipDismissed();
  });

  if (!open) return null;

  return (
    <aside className="mobile-remote-tip" role="status">
      <p>Tip: keep this open next to you while you play — no alt-tab needed.</p>
      <button
        type="button"
        className="mobile-remote-tip__dismiss"
        onClick={() => {
          dismissMobileRemoteTip();
          setOpen(false);
        }}
      >
        Got it
      </button>
    </aside>
  );
}
