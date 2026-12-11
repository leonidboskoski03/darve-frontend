import { ClientNavigation } from './client-navigation';
import { createBrowserRouter } from 'react-router-dom';
import { RouteError } from './route-error';
import { environment } from '@/services/config/index';
import { CreatorRuntime } from './creator-runtime';

const quietStatus = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
} as const;

export const createAppRouter = ({
  apiOrigin = environment.apiOrigin,
}: { apiOrigin?: string } = {}) =>
  createBrowserRouter([
    ...[
      '/contribute/:publicId',
      '/s/:slug',
      '/receipts',
      '/receipts/:checkoutId',
      '/payments/return',
      '/payments/cancel',
    ].map((path) => ({
      path,
      hydrateFallbackElement: (
        <p role="status" className="message-page">
          Opening contribution page…
        </p>
      ),
      lazy: () => import('./contribution'),
      errorElement: <RouteError />,
      handle: { apiOrigin },
    })),
    {
      element: (
        <ClientNavigation>
          <CreatorRuntime origin={apiOrigin} />
        </ClientNavigation>
      ),
      // Announced, not drawn: a flash of text before the page would only flicker.
      hydrateFallbackElement: (
        <p role="status" className="message-page" style={quietStatus}>
          Opening Darve…
        </p>
      ),
      errorElement: <RouteError />,
      children: [
        { path: '/', lazy: () => import('./home') },
        {
          path: '/welcome',
          lazy: async () => ({ Component: (await import('./home')).PublicHome }),
        },
        { path: '/privacy', lazy: () => import('./legal') },
        { path: '/safety', lazy: () => import('./legal') },
        { path: '/legal/terms', lazy: () => import('./legal') },
        { path: '/authorize', lazy: () => import('./creator-connection') },
        { path: '/onboarding', lazy: () => import('./onboarding') },
        {
          lazy: async () => ({ Component: (await import('./creator-guard')).CreatorGuard }),
          children: [
            { path: '/wizard', lazy: () => import('./wizard') },
            { path: '/integrations', lazy: () => import('./creator-connection') },
            { path: '/terms', lazy: () => import('./creator-connection') },
            { path: '/collection', lazy: () => import('./collection') },
            { path: '/collection/:roundId', lazy: () => import('./collection') },
            { path: '/collection/:roundId/suggestions', lazy: () => import('./suggestions') },
            { path: '/dashboard', lazy: () => import('./reporting') },
            { path: '/dashboard/analytics', lazy: () => import('./reporting') },
            { path: '/account', lazy: () => import('./creator-account') },
            { path: '/account/connections', lazy: () => import('./creator-connection') },
            { path: '/account/payments', lazy: () => import('./payout-settings') },
            { path: '/obs', lazy: () => import('./overlay-settings') },
            { path: '/coins', lazy: () => import('./coins') },
            { path: '/shop', lazy: () => import('./shop') },
            { path: '/templates', lazy: () => import('./templates') },
            { path: '/support', lazy: () => import('./support') },
            { path: '/support/:ticketId', lazy: () => import('./support') },
            { path: '/challenges', lazy: () => import('./reporting') },
            { path: '/challenges/:challengeId', lazy: () => import('./reporting') },
            { path: '/collection/:roundId/analytics', lazy: () => import('./reporting') },
          ],
        },
        { path: '*', lazy: () => import('./not-found') },
      ],
    },
  ]);
