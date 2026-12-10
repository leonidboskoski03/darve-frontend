import { useContext, useEffect } from 'react';
import { Navigate, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { CreatorAccess } from '@/features/creator-access/index';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import {
  oauthReturnNotice,
  oauthReturnSearch,
  rememberCreatorReturn,
  rememberLandingSignIn,
  safeCreatorReturn,
} from '@/services/identity-navigation/index';
import { creatorEntry } from './creator-entry';

const startableProviders = ['twitch', 'youtube', 'kick'] as const;

function Configured({ mode, origin }: { mode: 'connect' | 'terms'; origin: string }) {
  const { controller: session, snapshot } = useCreatorSession();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const signInEntry = useMatch('/authorize');
  // The landing Connect menu already asked which provider. Sign-in starts it once;
  // the choice then leaves the address so Back from the provider does not restart it.
  const chosen = new URLSearchParams(search).get('provider');
  const startProvider = signInEntry
    ? (startableProviders.find((provider) => provider === chosen) ?? null)
    : null;
  const clearProvider = () => {
    const query = new URLSearchParams(search);
    query.delete('provider');
    void navigate(
      { pathname, search: query.size ? '?' + query.toString() : '', hash },
      { replace: true },
    );
  };
  const returnTo = signInEntry
    ? safeCreatorReturn(new URLSearchParams(search).get('returnTo'))
    : null;
  if (signInEntry && snapshot.phase === 'authenticated')
    return (
      <Navigate
        replace
        to={creatorEntry(
          snapshot.user?.termsStatus.status === 'accepted',
          oauthReturnSearch(search),
          returnTo,
        )}
      />
    );
  return (
    <CreatorAccess
      runtime={{ origin, session, snapshot }}
      notice={
        ['authenticated', 'signed_out', 'expired'].includes(snapshot.phase)
          ? oauthReturnNotice(search, snapshot.phase === 'authenticated')
          : null
      }
      beforeSignIn={() => {
        rememberCreatorReturn(returnTo);
        // Chosen in the landing's menu: a cancel at the provider goes back to the landing.
        rememberLandingSignIn(startProvider !== null);
      }}
      startProvider={startProvider}
      onStartProvider={clearProvider}
      mode={mode}
    />
  );
}
export function Component() {
  const creator = useContext(CreatorSessionContext);
  const mode = useMatch('/terms') ? 'terms' : 'connect';
  useEffect(() => {
    document.title = mode === 'terms' ? 'Account terms — Darve' : 'Connect your stream — Darve';
  }, [mode]);
  return creator?.origin ? (
    <Configured mode={mode} origin={creator.origin} />
  ) : (
    <CreatorAccess runtime={null} notice={null} mode={mode} />
  );
}
