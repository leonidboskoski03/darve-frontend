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
  error,
}: {
  amount: string;
  currency: string;
  onAmount: (amount: string) => void;
  error?: string | null;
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
          enterKeyHint="done"
          autoComplete="off"
          value={amount}
          placeholder="0"
          aria-label={`Custom amount (${currency})`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'contribution-amount-error' : undefined}
          onChange={(event) => onAmount(event.target.value)}
        />
      </label>
      {error ? (
        <p id="contribution-amount-error" className="ds-field__error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="contribution-quick-picks" role="group" aria-label="Suggested amounts">
        {PRESETS.map((pick) => (
          <Button
            key={pick}
            tone="secondary"
            className="contribution-quick-pick"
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
