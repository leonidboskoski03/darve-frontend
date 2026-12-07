import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ClientNavigation } from '@/routes/client-navigation';
import { RouterProvider } from 'react-router-dom';
import { Toaster } from '@/design-system/toast';
import { createStaffRouter } from '@/routes/staff';
import {
  createStaffAccess,
  readStaffEntry,
  staffReviewSearch,
  staffCoinSearch,
  staffVerificationMessage,
} from '@/services/staff-access/index';
import '@/design-system/styles.css';

export function mountStaffAccess(configuration: {
  appEnv: 'local' | 'staging' | 'production';
  apiOrigin?: string;
  authorizationEndpoint?: string;
}) {
  const entry = readStaffEntry(window.location.href);
  // Strip proofs and arbitrary queries before mounting; retain only reviewed navigation filters.
  const verificationMessage =
    entry.path === '/' ? staffVerificationMessage(window.location.search) : null;
  const search =
    entry.path === '/reviews'
      ? staffReviewSearch(window.location.search)
      : entry.path === '/coins'
        ? staffCoinSearch(window.location.search)
        : '';
  window.history.replaceState(null, '', entry.path + search);
  let returnTo: (path: string) => void = () => {};
  const access = createStaffAccess({
    origin: configuration.apiOrigin,
    authorizationEndpoint: configuration.authorizationEndpoint,
    frontendOrigin: window.location.origin,
    appEnv: configuration.appEnv,
    invitation: entry.invitation,
    invitationInvalid: entry.invitationInvalid,
    returnPath: () => {
      const path = window.location.pathname;
      return path.startsWith('/tickets/')
        ? '/tickets'
        : path === '/staff/verify-email'
          ? entry.path
          : path;
    },
    navigateReturn: (path) => returnTo(path),
  });
  entry.invitation = null;
  const router = createStaffRouter(access, verificationMessage);
  returnTo = (path) => {
    void router.navigate(path, { replace: true });
  };
  const element = document.getElementById('root');
  if (!element) throw new Error('Staff root is missing.');
  const root = createRoot(element);
  root.render(
    <StrictMode>
      <ClientNavigation>
        <RouterProvider router={router} />
        <Toaster />
      </ClientNavigation>
    </StrictMode>,
  );
  access.start();
  const hide = () => access.stop();
  const show = (event: PageTransitionEvent) => {
    if (event.persisted) access.start();
  };
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
  return () => {
    access.stop();
    router.dispose();
    root.unmount();
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', show);
  };
}
