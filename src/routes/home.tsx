import { useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Landing } from '@/features/landing/index';
import { LandingOverlay } from './landing-overlay';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { LoadingState } from '@/design-system/loading-state';
import {
  oauthReturnSearch,
  rememberCreatorReturn,
  storedCreatorReturn,
} from '@/services/identity-navigation/index';
import { creatorEntry } from './creator-entry';

export function PublicHome() {
  useEffect(() => {
    document.title = 'Darve - The Engagement Engine';
  }, []);
  return <Landing connectHref="/authorize" OverlayDemo={LandingOverlay} />;
}

function SignedInEntry() {
  const { snapshot } = useCreatorSession();
  const { search } = useLocation();
  const callback = oauthReturnSearch(search);
  const [returnTo] = useState(() => (callback ? storedCreatorReturn() : null));
  const willResume =
    snapshot.phase === 'authenticated' &&
    new URLSearchParams(callback).get('oauth_result') === 'success' &&
    returnTo !== null;
  useEffect(() => {
    if (willResume) rememberCreatorReturn(null);
  }, [willResume]);
  // The landing paints at once while the session is checked; a signed-in visitor is then
  // sent on. Only an OAuth return waits on a status, since it must not show the landing.
  if (snapshot.phase === 'loading')
    return callback ? <LoadingState label="Checking your session" /> : <PublicHome />;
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
  return <PublicHome />;
}

export function Component() {
  return useContext(CreatorSessionContext) ? <SignedInEntry /> : <PublicHome />;
}
