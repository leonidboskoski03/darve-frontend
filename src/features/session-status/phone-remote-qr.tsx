import { useMemo } from 'react';
import { qrMatrix } from '@/services/overlay/index';

/** Same-origin /dashboard QR used by Account phone remote. */
export function PhoneRemoteQr({ className }: { className?: string }) {
  const dashboardUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URL('/dashboard', window.location.origin).href;
  }, []);
  const qr = useMemo(() => (dashboardUrl ? qrMatrix(dashboardUrl) : null), [dashboardUrl]);
  if (!qr) return null;
  return (
    <div className={className} aria-hidden="true">
      <svg viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges">
        <rect width={qr.size} height={qr.size} fill="#0f1114" />
        <path d={qr.path} fill="#F4F4F6" />
      </svg>
    </div>
  );
}
