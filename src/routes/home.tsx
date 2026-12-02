import { useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Landing } from '@/features/landing/index';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import { LoadingState } from '@/design-system/loading-state';
import {
  oauthReturnSearch,
  rememberCreatorReturn,
  storedCreatorReturn,
} from '@/services/identity-navigation/index';

export function PublicHome() {
  useEffect(() => {
    document.title = 'Darve · Make Your Stream Legendary';
  }, []);
  // Design lane: Connect → Wizard → Dashboard. Real OAuth still enters via /authorize
  // when Leonid wires provider return; landing CTA previews the wizard first.
  return <Landing connectHref="/wizard" />;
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
  if (willResume) return <Navigate replace to={returnTo} />;
  if (snapshot.phase === 'loading') return <LoadingState label="Checking your session" />;
  // After Connect → Wizard, signed-in home lands on the dashboard (design preview).
  if (snapshot.phase === 'authenticated')
    return <Navigate replace to={{ pathname: '/dashboard', search: callback }} />;
  if (callback) {
    const query = new URLSearchParams(callback);
    if (returnTo) query.set('returnTo', returnTo);
    // Design preview: provider return continues into the setup wizard.
    return <Navigate replace to={{ pathname: '/wizard', search: '?' + query.toString() }} />;
  }
  return <PublicHome />;
}

export function Component() {
  return useContext(CreatorSessionContext) ? <SignedInEntry /> : <PublicHome />;
}
