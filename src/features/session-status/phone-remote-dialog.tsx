import { Dialog } from '@/design-system/dialog';
import { PhoneRemoteQr } from './phone-remote-qr';
import './phone-remote-dialog.css';

/** Phone remote QR in Account menu. Same-origin /dashboard only. No auth tokens. */
export function PhoneRemoteDialog({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  return (
    <Dialog
      open={open}
      title="Scan the QR code"
      description="Open the dashboard on your phone so you can run Darve while you play. No need to alt-tab out of your game."
      onDismiss={onDismiss}
      className="phone-remote-dialog"
    >
      <div className="phone-remote-dialog__stage">
        <PhoneRemoteQr className="phone-remote-dialog__qr" />
      </div>
    </Dialog>
  );
}
