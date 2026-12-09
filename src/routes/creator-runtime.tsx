import { lazy, Suspense } from 'react';
import { useLocation } from 'react-router-dom';
import { ConnectionLoading } from '@/design-system/connection-loading';
import { loadCreatorBoundary } from '@/features/session-status/index';
import { RootLayout } from './root-layout';
const CreatorBoundary = lazy(loadCreatorBoundary);

export function CreatorRuntime({ origin }: { origin: string | undefined }) {
  // The public landing paints straight after this tiny module loads; a branded loading
  // screen for that split second only flashed in front of it. A sign-in return to `/`
  // shows the same cover the rest of that return shows.
  const { pathname, search } = useLocation();
  const signingIn = new URLSearchParams(search).has('oauth_result');
  return origin ? (
    <Suspense
      fallback={
        signingIn ? (
          <ConnectionLoading cover label="Signing you in…" />
        ) : pathname === '/' ? null : (
          <ConnectionLoading />
        )
      }
    >
      <CreatorBoundary origin={origin}>
        <RootLayout />
      </CreatorBoundary>
    </Suspense>
  ) : (
    <RootLayout />
  );
}
