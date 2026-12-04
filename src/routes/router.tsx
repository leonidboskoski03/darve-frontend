import { ClientNavigation } from './client-navigation';
import { createBrowserRouter } from 'react-router-dom';
import { RouteError } from './route-error';
import { environment } from '@/services/config/index';
import { CreatorRuntime } from './creator-runtime';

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
      hydrateFallbackElement: (
        <p role="status" className="message-page">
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
            { path: '/account', lazy: () => import('./creator-account') },
            { path: '/account/payments', lazy: () => import('./payout-settings') },
            { path: '/obs', lazy: () => import('./overlay-settings') },
            { path: '/coins', lazy: () => import('./coins') },
            { path: '/shop', lazy: () => import('./templates') },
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
