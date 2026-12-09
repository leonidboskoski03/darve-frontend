import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { ConnectionLoading } from '@/design-system/connection-loading';
import { loadCreatorBoundary } from '@/features/session-status/index';
import { RootLayout } from './root-layout';
const CreatorBoundary = lazy(loadCreatorBoundary);

export function CreatorRuntime({ origin }: { origin: string | undefined }) {
  // The public landing paints straight after this tiny module loads; a branded loading
  // screen for that split second only flashed in front of it.
  const landing = useLocation().pathname === '/';
  return origin ? (
    <Suspense fallback={landing ? null : <ConnectionLoading />}>
      <CreatorBoundary origin={origin}>
        <RootLayout />
      </CreatorBoundary>
    </Suspense>
  ) : (
    <RootLayout />
  );
}
