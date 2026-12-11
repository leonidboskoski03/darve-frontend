import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { createAppRouter } from '@/routes/router';
import { MotionProvider } from '@/motion/provider';
import { Toaster } from '@/design-system/toast';
import '@/design-system/styles.css';
import './collection-fixture.css';

// Real route composition with an explicit local API. Browser cases supply labelled synthetic HTTP;
// actual backend acceptance separately runs the regular configured application entry.
const query = new URLSearchParams(window.location.search);
const view = query.get('view');
const round = query.get('roundId');
const reportingView = ['dashboard', 'insights', 'history', 'challenge', 'analytics'].includes(
  view ?? '',
);
const reportingSearch = new URLSearchParams();
const wizardSearch = new URLSearchParams(query);
wizardSearch.delete('view');
for (const key of [
  'timeZone',
  'fromDate',
  'throughDate',
  'broadcastId',
  'scope',
  'status',
  'displayId',
]) {
  if (query.has(key)) reportingSearch.set(key, query.get(key)!);
}
const path =
  view === 'wizard' || view === 'onboarding'
    ? '/' + view + (wizardSearch.size ? '?' + wizardSearch.toString() : '')
    : view === 'oauth-return'
      ? '/?oauth_result=success'
      : ['account', 'payouts'].includes(view ?? '')
        ? view === 'account'
          ? '/account'
          : '/account/payments' + window.location.hash
        : view === 'templates' || view === 'shop'
          ? '/' +
            view +
            (query.has('look') ? '?look=' + encodeURIComponent(query.get('look')!) : '')
          : view === 'coins'
            ? '/coins'
            : view === 'support'
              ? '/support' +
                (query.has('ticketId') ? '/' + encodeURIComponent(query.get('ticketId')!) : '') +
                (query.has('context') && query.has('resource')
                  ? '?' +
                    new URLSearchParams({
                      context: query.get('context')!,
                      resource: query.get('resource')!,
                    }).toString()
                  : '')
              : reportingView
                ? (view === 'dashboard'
                    ? '/dashboard'
                    : view === 'insights'
                      ? '/dashboard/analytics'
                      : view === 'history'
                        ? '/challenges'
                        : view === 'challenge'
                          ? '/challenges/' + encodeURIComponent(query.get('challengeId') ?? '')
                          : '/collection/' + encodeURIComponent(round ?? '') + '/analytics') +
                  (reportingSearch.size ? '?' + reportingSearch.toString() : '')
                : view === 'obs'
                  ? '/obs' +
                    (query.has('displayId')
                      ? '?displayId=' + encodeURIComponent(query.get('displayId')!)
                      : '')
                  : view === 'review'
                    ? '/collection/' +
                      encodeURIComponent(round ?? '') +
                      '/suggestions' +
                      (query.has('filter')
                        ? '?filter=' + encodeURIComponent(query.get('filter')!)
                        : '')
                    : view === 'collection'
                      ? '/collection' + (round ? '/' + encodeURIComponent(round) : '')
                      : view === 'integrations'
                        ? '/integrations'
                        : view === 'terms'
                          ? '/terms'
                          : '/authorize' +
                            (query.has('provider')
                              ? '?provider=' + encodeURIComponent(query.get('provider')!)
                              : '');
window.history.replaceState(window.history.state, '', path);
const root = document.getElementById('root');
if (!root) throw new Error('Missing creator acceptance root.');
createRoot(root).render(
  <StrictMode>
    <MotionProvider>
      <RouterProvider router={createAppRouter({ apiOrigin: 'http://127.0.0.1:3310' })} />
      <Toaster />
      {view === 'collection' || view === 'review' || reportingView ? (
        <aside className="collection-fixture-label" aria-label="Synthetic acceptance fixture">
          {reportingView
            ? 'SYNTHETIC API FIXTURE · NO REAL PAYMENTS'
            : 'SYNTHETIC API FIXTURE · NO LIVE COLLECTION'}
        </aside>
      ) : null}
    </MotionProvider>
  </StrictMode>,
);
