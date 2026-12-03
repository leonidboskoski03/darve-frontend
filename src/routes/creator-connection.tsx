import { useContext, useEffect } from 'react';
import { Navigate, useLocation, useMatch } from 'react-router-dom';
import { CreatorAccess } from '@/features/creator-access/index';
import { CreatorSessionContext, useCreatorSession } from '@/features/session-status/index';
import {
  oauthReturnNotice,
  oauthReturnSearch,
  rememberCreatorReturn,
  safeCreatorReturn,
} from '@/services/identity-navigation/index';
import { creatorEntry } from './creator-entry';

function Configured({ mode, origin }: { mode: 'connect' | 'terms'; origin: string }) {
  const { controller: session, snapshot } = useCreatorSession();
  const { search } = useLocation();
  const signInEntry = useMatch('/authorize');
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
      beforeSignIn={() => rememberCreatorReturn(returnTo)}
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
