import { useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Landing, type ConnectProvider } from '@/features/landing/index';
import { LandingOverlay } from './landing-overlay';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { ConnectionLoading } from '@/design-system/connection-loading';
import { createCreatorAccessClient } from '@/services/creator-access/index';
import {
  oauthReturnSearch,
  rememberCreatorReturn,
  rememberLandingSignIn,
  startedOnLanding,
  storedCreatorReturn,
} from '@/services/identity-navigation/index';
import { creatorEntry } from './creator-entry';

export function PublicHome({
  onConnect,
}: {
  onConnect?: ((provider: ConnectProvider) => Promise<unknown> | null) | undefined;
}) {
  useEffect(() => {
    document.title = 'Darve - The Engagement Engine';
  }, []);
  return <Landing connectHref="/authorize" onConnect={onConnect} OverlayDemo={LandingOverlay} />;
}

function SignedInEntry() {
  const { controller, snapshot } = useCreatorSession();
  const { search } = useLocation();
  const callback = oauthReturnSearch(search);
  const client = useMemo(
    () =>
      controller.origin
        ? createCreatorAccessClient({ origin: controller.origin, session: controller })
        : null,
    [controller],
  );
  // The landing's Connect menu goes straight to the provider: no sign-in page in between.
  // Until the session is known (or for a signed-in visitor) it falls back to that page.
  const connect = (provider: ConnectProvider) => {
    if (!client || !['signed_out', 'expired'].includes(controller.getSnapshot().phase)) return null;
    rememberCreatorReturn(null);
    rememberLandingSignIn(true);
    return client
      .authorize(provider, { intent: 'sign_in', returnPath: '/', connectionId: null })
      .catch((error: unknown) => {
        rememberLandingSignIn(false);
        throw error;
      });
  };
  const result = new URLSearchParams(callback).get('oauth_result');
  const fromLanding = callback !== '' && startedOnLanding();
  // The mark only lives for one return: dropped once that return has been handled.
  useEffect(() => {
    if (!callback || snapshot.phase !== 'loading') rememberLandingSignIn(false);
  }, [callback, snapshot.phase]);
  const [returnTo] = useState(() => (callback ? storedCreatorReturn() : null));
  const willResume =
    snapshot.phase === 'authenticated' &&
    new URLSearchParams(callback).get('oauth_result') === 'success' &&
    returnTo !== null;
  useEffect(() => {
    if (willResume) rememberCreatorReturn(null);
  }, [willResume]);
  // Cancelled at the provider after starting on the landing: straight back to the landing.
  if (fromLanding && result === 'cancelled') return <Navigate replace to="/" />;
  // The landing paints at once while the session is checked; a signed-in visitor is then
  // sent on. Only an OAuth return waits on a status, since it must not show the landing.
  if (snapshot.phase === 'loading')
    return callback ? (
      <ConnectionLoading cover label="Signing you in…" />
    ) : (
      <PublicHome onConnect={connect} />
    );
  if (snapshot.phase === 'authenticated')
    return (
      <Navigate
        replace
        to={creatorEntry(
          snapshot.user?.termsStatus.status === 'accepted',
          callback,
          willResume ? returnTo : null,
        )}
      />
    );
  if (callback) {
    const query = new URLSearchParams(callback);
    if (returnTo) query.set('returnTo', returnTo);
    return <Navigate replace to={{ pathname: '/authorize', search: '?' + query.toString() }} />;
  }
  return <PublicHome onConnect={connect} />;
}

export function Component() {
  return useContext(CreatorSessionContext) ? <SignedInEntry /> : <PublicHome />;
}
