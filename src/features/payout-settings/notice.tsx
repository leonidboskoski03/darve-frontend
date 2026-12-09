import type { ReactNode } from 'react';
import { CircleAlert } from 'lucide-react';

export function PayoutNotice({
  children,
  alert = false,
}: {
  children: ReactNode;
  alert?: boolean;
}) {
  return (
    <p className="payout-notice" role={alert ? 'alert' : 'status'}>
      <span className="payout-notice__icon" aria-hidden="true">
        <CircleAlert size={16} />
      </span>
      <span>{children}</span>
    </p>
  );
}
