import { mountStaffAccess } from '../staff-bootstrap';
// Test fixture: `?view=bots` opens the dedicated /bots route.
const bots = new URLSearchParams(window.location.search).get('view') === 'bots';
window.history.replaceState(null, '', bots ? '/bots' : '/coins' + window.location.search);
mountStaffAccess({
  appEnv: 'local',
  apiOrigin: 'http://127.0.0.1:3320',
  authorizationEndpoint: 'http://127.0.0.1:3321/authorize',
});
