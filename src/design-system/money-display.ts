const SYMBOLS: Record<string, string> = {
  EUR: '€',
  USD: '$',
};

/** Product UI money: symbol prefix, e.g. €10.00 / $10.00. */
export function moneyDisplay(amountMinor: string | null, currency: string): string {
  if (amountMinor === null) return 'Unavailable';

  const negative = amountMinor.startsWith('-');
  const digits = negative ? amountMinor.slice(1) : amountMinor;
  if (!/^\d+$/.test(digits)) return `${amountMinor} minor units · ${currency}`;

  const padded = digits.padStart(3, '0');
  const wholeRaw = padded.slice(0, -2).replace(/^0+(?=\d)/, '') || '0';
  const frac = padded.slice(-2);
  const withGroup = wholeRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimal = `${withGroup}.${frac}`;
  const signed = negative ? `-${decimal}` : decimal;
  const symbol = SYMBOLS[currency];
  return symbol ? `${negative ? '-' : ''}${symbol}${decimal}` : `${signed} ${currency}`;
}
