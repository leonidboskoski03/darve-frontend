import { Button } from '@/design-system/button';

const PRESETS = ['2', '5', '10', '20', '50', '100'] as const;

function currencySymbol(currency: string) {
  try {
    const part = new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    })
      .formatToParts(0)
      .find((entry) => entry.type === 'currency');
    return part?.value ?? currency;
  } catch {
    return currency;
  }
}

function formatPreset(amount: string, currency: string) {
  return `${currencySymbol(currency)}${amount}`;
}

export function AmountPicker({
  amount,
  currency,
  onAmount,
}: {
  amount: string;
  currency: string;
  onAmount: (amount: string) => void;
}) {
  const symbol = currencySymbol(currency);
  return (
    <fieldset className="contribution-amount">
      <legend className="contribution-amount__legend">Choose an amount</legend>
      <label className="contribution-amount__selected">
        <span className="contribution-amount__currency" aria-hidden="true">
          {symbol}
        </span>
        <input
          className="contribution-amount__input"
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          placeholder="0"
          aria-label={`Custom amount (${currency})`}
          onChange={(event) => onAmount(event.target.value)}
        />
        <span className="contribution-amount__edit" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
            <path
              d="M11.5 2.5l2 2M3 13l.7-2.8L11.2 2.7a1.4 1.4 0 0 1 2 2L5.8 12.1 3 13z"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </label>
      <div className="contribution-quick-picks">
        {PRESETS.map((pick) => (
          <Button
            key={pick}
            tone="secondary"
            aria-pressed={amount === pick}
            onClick={() => onAmount(pick)}
          >
            {formatPreset(pick, currency)}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
