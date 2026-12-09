/**
 * Daily euro reference rates published by the European Central Bank, read through the free
 * Frankfurter API (no key, no account). Used only to show an approximate dollar total; Darve's own
 * money records always stay in their original currency.
 */
const SOURCE = 'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=USD';

export type EuroToDollar = {
  /** Dollars per euro. */
  rate: number;
  /** The ECB publication day, YYYY-MM-DD. */
  date: string;
};

export async function fetchEuroToDollar(signal?: AbortSignal): Promise<EuroToDollar> {
  const response = await fetch(SOURCE, {
    signal: signal ?? null,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error('Exchange rate unavailable');
  const body = (await response.json()) as { date?: unknown; rates?: { USD?: unknown } };
  const rate = body.rates?.USD;
  const date = body.date;
  if (typeof rate !== 'number' || !(rate > 0) || rate > 10 || typeof date !== 'string')
    throw new Error('Exchange rate unreadable');
  return { rate, date };
}

/** Euro minor units converted to dollar minor units, rounded to the cent. */
export function euroMinorToDollarMinor(euroMinor: string, rate: number) {
  return Math.round(Number(euroMinor) * rate);
}
