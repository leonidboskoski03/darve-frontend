import { lazy, Suspense } from 'react';
import { ConnectionLoading } from '@/design-system/connection-loading';
import { loadCreatorBoundary } from '@/features/session-status/index';
import { RootLayout } from './root-layout';
const CreatorBoundary = lazy(loadCreatorBoundary);

export function CreatorRuntime({ origin }: { origin: string | undefined }) {
  return origin ? (
    <Suspense fallback={<ConnectionLoading />}>
      <CreatorBoundary origin={origin}>
        <RootLayout />
      </CreatorBoundary>
    </Suspense>
  ) : (
    <RootLayout />
  );
}
