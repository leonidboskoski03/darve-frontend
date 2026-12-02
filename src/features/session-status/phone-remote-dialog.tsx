import { useMemo } from 'react';
import { Dialog } from '@/design-system/dialog';
import { qrMatrix } from '@/services/overlay/index';
import './phone-remote-dialog.css';

/** Phone remote QR in Account menu — same-origin /dashboard only. No auth tokens. */
export function PhoneRemoteDialog({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  const dashboardUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URL('/dashboard', window.location.origin).href;
  }, []);
  const qr = useMemo(() => (dashboardUrl ? qrMatrix(dashboardUrl) : null), [dashboardUrl]);

  if (!qr) return null;

  return (
    <Dialog
      open={open}
      title="Phone remote"
      description="Scan with your camera to open the dashboard on your phone."
      onDismiss={onDismiss}
      className="phone-remote-dialog"
    >
      <div className="phone-remote-dialog__stage">
        <div className="phone-remote-dialog__glow" aria-hidden="true" />
        <div className="phone-remote-dialog__qr" aria-hidden="true">
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges">
            <rect width={qr.size} height={qr.size} fill="#0F0F11" />
            <path d={qr.path} fill="#F4F4F6" />
          </svg>
        </div>
      </div>
    </Dialog>
  );
}
