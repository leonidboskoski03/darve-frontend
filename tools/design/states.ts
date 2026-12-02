import { contributionIds } from '../../src/services/contributions/fixture.test-helper';
import { displayId } from '../../src/services/realtime/fixtures.test-support';
import { reportingIds } from '../../src/services/reporting/fixture.test-helper';
import { ids as supportIds } from '../../src/services/support/fixture.test-helper';

/** Menu order is insertion order — keep this list intentional. */
export const states = {
  landing: ['Landing', '/welcome'],
  legalTerms: ['Legal · Terms', '/legal/terms'],
  privacy: ['Legal · Privacy', '/privacy'],
  safety: ['Legal · Safety', '/safety'],
  wizardWelcome: ['Wizard · Welcome', '/wizard?step=0'],
  wizardOverlay: ['Wizard · Overlay', '/wizard?step=1'],
  wizardPayouts: ['Wizard · Payouts', '/wizard?step=2'],
  wizardLegal: ['Wizard · Legal', '/wizard?step=3'],
  wizardFinished: ['Wizard · Finished', '/wizard?step=4'],
  dashboard: ['Dashboard', '/dashboard'],
  dashboardGoalNotReached: ['Dashboard · goal not reached', '/dashboard'],
  dashboardGoalReached: ['Dashboard · goal reached', '/dashboard'],
  collection: ['Collection', '/collection'],
  history: ['Past Challenges', '/challenges'],
  challenge: [
    'Past Challenge details',
    '/challenges/' + reportingIds.challenge + '?from=challenges',
  ],
  overlay: ['Overlay', '/obs?displayId=' + displayId],
  shop: ['Shop', '/shop'],
  coins: ['Coins', '/coins'],
  account: ['My account', '/account'],
  connections: ['Connections', '/integrations'],
  payouts: ['Payout settings', '/account/payments'],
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
