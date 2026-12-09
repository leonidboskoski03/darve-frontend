import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { createAppRouter } from '@/routes/router';
import {
  hasSetupPayoutReturn,
  rememberLandingSignIn,
  sanitizeOAuthReturn,
  startedOnLanding,
} from '@/services/identity-navigation/index';
import { sanitizePaymentReturn } from '@/services/contributions/index';
import { AppProviders } from './providers';
import '@/design-system/styles.css';

// Reasons the API gives when a Stripe account link returns unfinished.
const stripeReturnHashes = new Set([
  '#stripe-account-ineligible',
  '#stripe-account-in-use',
  '#stripe-link-failed',
]);
const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing.');
const cleanReturn = sanitizeOAuthReturn(window.location.href);
if (cleanReturn) window.history.replaceState(window.history.state, '', cleanReturn);
// Cancelled at the provider after starting on the landing: open the landing itself, so no
// sign-in screen shows for even a frame.
if (
  window.location.pathname === '/' &&
  new URLSearchParams(window.location.search).get('oauth_result') === 'cancelled' &&
  startedOnLanding()
) {
  rememberLandingSignIn(false);
  window.history.replaceState(null, '', '/');
}
const current = new URL(window.location.href);
const cleanPaymentReturn =
  current.pathname === '/payments/return' &&
  !current.searchParams.has('checkout') &&
  hasSetupPayoutReturn()
    ? '/account/payments'
    : sanitizePaymentReturn(current.href);
if (cleanPaymentReturn) window.history.replaceState(null, '', cleanPaymentReturn);
if (
  /^\/account\/payments\/?$/i.test(window.location.pathname) &&
  (window.location.pathname !== '/account/payments' ||
    window.location.search ||
    window.location.hash)
)
  window.history.replaceState(
    null,
    '',
    '/account/payments' +
      (stripeReturnHashes.has(window.location.hash) ? window.location.hash : ''),
  );
const router = createAppRouter();

createRoot(root).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
