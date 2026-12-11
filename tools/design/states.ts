import { ids as collectionIds } from '../../src/services/collection/fixture.test-helper';
import { contributionIds } from '../../src/services/contributions/fixture.test-helper';
import { ids as supportIds } from '../../src/services/support/fixture.test-helper';

/** Sample closed round so Collected challenges can render ideas in design preview. */
const demoRound = collectionIds.round;
const pastChallengeId = 'bbbbbbbb-bbbb-4ccc-8ddd-eeeeeeeeeee9';

/** Menu order is insertion order — keep this list intentional. */
export const states = {
  landing: ['Landing', '/welcome'],
  legalTerms: ['Legal · Terms', '/legal/terms'],
  privacy: ['Legal · Privacy', '/privacy'],
  safety: ['Legal · Safety', '/safety'],
  wizardWelcome: [
    'Wizard · Welcome',
    '/wizard?step=welcome&oauth_result=success&oauth_provider=twitch',
  ],
  wizardTerms: ['Wizard · Terms', '/wizard?step=terms'],
  wizardOverlay: ['Wizard · Overlay', '/wizard?step=overlay'],
  wizardPayouts: ['Wizard · Payouts', '/wizard?step=payouts'],
  wizardReady: ['Wizard · Ready', '/wizard?step=ready'],
  dashboard: ['Dashboard', '/dashboard'],
  dashboardGoLive: ['Dashboard · offline, then goes live', '/dashboard'],
  dashboardGoalNotReached: ['Dashboard · goal not reached', '/dashboard'],
  dashboardGoalReached: ['Dashboard · goal reached', '/dashboard'],
  dashboardCompleted: ['Dashboard · challenge completed', '/dashboard'],
  dashboardRecentFull: ['Dashboard · Recent Activity full', '/dashboard?round=' + demoRound],
  collection: ['Collection', '/collection'],
  collectionIdeas: ['Collection · ideas ready', '/collection?round=' + demoRound],
  history: ['Past Challenges', '/challenges'],
  historyFilled: ['Past Challenges · with examples', '/challenges'],
  challenge: [
    'Past Challenge details',
    '/challenges/' + pastChallengeId + '?from=challenges&view=past',
  ],
  overlay: ['Overlay', '/obs'],
  overlayFirstSetup: ['Overlay · First setup', '/obs'],
  shop: ['Shop', '/shop'],
  coins: ['Coins', '/coins'],
  account: ['My account', '/account'],
  connections: ['Connections · All ready', '/account/connections'],
  connectionsReconnect: ['Connections · Needs reconnect', '/account/connections'],
  connectionsEmpty: ['Connections · Not connected', '/account/connections'],
  connectionsBot: ['Connections · DarveBot not configured', '/account/connections'],
  connectionsChecking: ['Connections · Checking', '/account/connections'],
  connectionsError: ['Connections · Request error and retry', '/account/connections'],
  payouts: ['Payout settings', '/account/payments'],
  payoutsConnect: ['Payouts · Connect and reconnect', '/account/payments'],
  payoutsSetup: ['Payouts · Continue setup', '/account/payments'],
  payoutsVerify: ['Payouts · Verify and start over', '/account/payments'],
  payoutsExpired: ['Payouts · Expired and unavailable', '/account/payments'],
  payoutsOffline: ['Payouts · Unconfigured and offline', '/account/payments'],
  payoutsLoading: ['Payouts · Loading', '/account/payments'],
  support: ['Support', '/support'],
  supportTicket: ['Support conversation', '/support/' + supportIds.ticket],
  contribution: ['Public contribution page', '/contribute/' + contributionIds.public],
  receiptPending: ['Receipt · pending', '/receipts/' + contributionIds.checkout],
  receiptSucceeded: ['Receipt · succeeded', '/receipts/' + contributionIds.payment],
} as const;

export type DesignState = keyof typeof states;

export function isDesignState(value: string): value is DesignState {
  return Object.hasOwn(states, value);
}

/** Design modes that show sample collected ideas (AI-ranked chat suggestions). */
export function showsCollectedIdeas(mode: DesignState) {
  return mode === 'dashboardRecentFull' || mode === 'collectionIdeas';
}

/** Design modes that show sample past challenges in History. */
export function showsHistoryExamples(mode: DesignState) {
  return mode === 'historyFilled' || mode === 'challenge';
}
