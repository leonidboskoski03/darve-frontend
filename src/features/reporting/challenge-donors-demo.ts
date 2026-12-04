import type { ChallengeDonor } from './challenge-donors';

/** One stream connection only — tips come through the creator’s linked platform. */
const DEMO_PLATFORM = 'twitch' as const;

type DemoTip = {
  displayName: string;
  amountMinor: string;
  donatedAtLabel: string;
};

function demoDonors(tips: DemoTip[]): ChallengeDonor[] {
  return tips.map((tip, index) => ({
    id: 'donor-' + (index + 1),
    displayName: tip.displayName,
    provider: DEMO_PLATFORM,
    amountMinor: tip.amountMinor,
    currency: 'EUR',
    donatedAtLabel: tip.donatedAtLabel,
  }));
}

/**
 * Design-preview donors until Leonid exposes challenge-donor reads.
 * Amounts sum exactly to the live challenge “Raised so far” totals in tools/design/server.ts
 * (goal not reached €28.50 / goal reached €50.00).
 */
export const DESIGN_DEMO_DONORS_PENDING = demoDonors([
  { displayName: 'pixelotter', amountMinor: '500', donatedAtLabel: 'Just now' },
  { displayName: 'mossandink', amountMinor: '400', donatedAtLabel: '1 min ago' },
  { displayName: 'NovaTips', amountMinor: '250', donatedAtLabel: '2 min ago' },
  { displayName: 'sketchfox', amountMinor: '300', donatedAtLabel: '3 min ago' },
  { displayName: 'inkgoblin', amountMinor: '150', donatedAtLabel: '4 min ago' },
  { displayName: 'NextLevelTV', amountMinor: '350', donatedAtLabel: '5 min ago' },
  { displayName: 'chatcrumb', amountMinor: '100', donatedAtLabel: '6 min ago' },
  { displayName: 'luna_draws', amountMinor: '250', donatedAtLabel: '8 min ago' },
  { displayName: 'emberwave', amountMinor: '200', donatedAtLabel: '9 min ago' },
  { displayName: 'reefpixel', amountMinor: '150', donatedAtLabel: '10 min ago' },
  { displayName: 'softbit', amountMinor: '100', donatedAtLabel: '12 min ago' },
  { displayName: 'velvet_queue', amountMinor: '100', donatedAtLabel: '14 min ago' },
]);
// sum = 2850 → €28.50

export const DESIGN_DEMO_DONORS_FUNDED = demoDonors([
  { displayName: 'pixelotter', amountMinor: '750', donatedAtLabel: 'Just now' },
  { displayName: 'mossandink', amountMinor: '500', donatedAtLabel: '1 min ago' },
  { displayName: 'NovaTips', amountMinor: '400', donatedAtLabel: '2 min ago' },
  { displayName: 'sketchfox', amountMinor: '500', donatedAtLabel: '3 min ago' },
  { displayName: 'inkgoblin', amountMinor: '250', donatedAtLabel: '4 min ago' },
  { displayName: 'NextLevelTV', amountMinor: '600', donatedAtLabel: '5 min ago' },
  { displayName: 'chatcrumb', amountMinor: '200', donatedAtLabel: '6 min ago' },
  { displayName: 'luna_draws', amountMinor: '450', donatedAtLabel: '8 min ago' },
  { displayName: 'emberwave', amountMinor: '350', donatedAtLabel: '9 min ago' },
  { displayName: 'reefpixel', amountMinor: '400', donatedAtLabel: '10 min ago' },
  { displayName: 'softbit', amountMinor: '300', donatedAtLabel: '12 min ago' },
  { displayName: 'velvet_queue', amountMinor: '300', donatedAtLabel: '14 min ago' },
]);
// sum = 5000 → €50.00
