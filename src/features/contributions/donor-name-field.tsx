import { useId } from 'react';
import { donorNameMax, type DonorNameCheck } from '@/services/contributions/index';

export function DonorNameField({
  value,
  check,
  onChange,
}: {
  value: string;
  check: DonorNameCheck;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const invalid = check.state === 'invalid';
  return (
    <div className="ds-field contribution-donor">
      <label className="ds-field__label" htmlFor={id + '-input'}>
        Name shown on stream (optional)
      </label>
      <input
        id={id + '-input'}
        className="ds-input"
        autoComplete="nickname"
        maxLength={donorNameMax + 15}
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? id + '-hint ' + id + '-error' : id + '-hint'}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={id + '-hint'} className="contribution-muted">
        Up to {donorNameMax} characters. It can appear as the latest or top supporter on the stream.
        Leave it empty to stay anonymous.
      </p>
      {check.state === 'invalid' && (
        <p id={id + '-error'} className="contribution-donor__error" role="alert">
          {check.message} Payment stays closed until the name is fixed or removed.
        </p>
      )}
    </div>
  );
}
