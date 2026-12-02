import { moneyDisplay } from '@/design-system/money-display';
import type { DashboardMoneyDto } from '@/services/contracts/index';

/** Presentation-only USD→EUR until backend owns FX. 1 USD ≈ 0.92 EUR. */
const USD_TO_EUR_NUM = 92n;
const USD_TO_EUR_DEN = 100n;

/** Sum total tipped across currencies into one EUR display amount. */
export function totalTippedInEur(rows: DashboardMoneyDto[]) {
  let minor = 0n;
  for (const row of rows) {
    const amount = BigInt(row.grossContributions);
    if (row.currency === 'EUR') minor += amount;
    else if (row.currency === 'USD') minor += (amount * USD_TO_EUR_NUM) / USD_TO_EUR_DEN;
  }
  return moneyDisplay(minor.toString(), 'EUR');
}
