import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { MenuSelect } from '@/design-system/menu-select';
import { moneyDisplay } from '@/design-system/money-display';
import {
  reviewMessage,
  uncertainReview,
  type AcceptanceIdea,
  type ReviewPage,
  type SuggestionClient,
  type AcceptanceAttempt,
  type AcceptedChallenge,
  type AcceptancePolicy,
} from '@/services/suggestions/index';
import './review.css';

const DURATION_CHIPS = [5, 10, 15, 30] as const;
const GOAL_CHIPS = ['10', '25', '50', '100'] as const;

function currencySymbol(currency: string) {
  if (currency === 'EUR') return '€';
  if (currency === 'USD') return '$';
  return currency + ' ';
}

function minutesLabel(seconds: number) {
  const mins = seconds / 60;
  if (!Number.isFinite(mins)) return `${seconds} sec`;
  if (Number.isInteger(mins)) return mins === 1 ? '1 min' : `${mins} min`;
  return `${mins} min`;
}

export function AcceptDialog({
  client,
  page,
  item,
  current,
  allowed,
  onDismiss,
  onAccepted,
  onReconcile,
}: {
  client: SuggestionClient;
  page: ReviewPage;
  item: AcceptanceIdea;
  current: AcceptanceIdea | undefined;
  allowed: boolean;
  onDismiss: () => void;
  onAccepted: (value: AcceptedChallenge) => void;
  onReconcile: () => Promise<unknown>;
}) {
  const [decimal, setDecimal] = useState('25');
  const [goalCustom, setGoalCustom] = useState(false);
  const [currency, setCurrency] = useState('EUR');
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [minutes, setMinutes] = useState('10');
  const [durationCustom, setDurationCustom] = useState(false);
  const [attempt, setAttempt] = useState<AcceptanceAttempt | null>(null);
  const [inputError, setInputError] = useState<unknown>(null);
  const [fieldErrors, setFieldErrors] = useState<{ goal?: string; duration?: string }>({});
  const [denied, setDenied] = useState(false);
  const policyRead = useQuery({
    queryKey: client.scope.key(['suggestion-acceptance-policy']),
    gcTime: 0,
    queryFn: ({ signal }) => client.acceptancePolicy(signal),
  });
  const policy = policyRead.data;
  const [consentedPolicy, setConsentedPolicy] = useState<AcceptancePolicy | null>(null);
  const currencies = Object.keys(policy?.currencies ?? {}).filter((value) =>
    ['EUR', 'USD'].includes(value),
  );
  const chosenCurrency = currencies.includes(currency) ? currency : (currencies[0] ?? '');
  const limits = policy?.currencies[chosenCurrency];
  const mutation = useMutation({
    mutationFn: (value: AcceptanceAttempt) => client.accept(value),
    retry: false,
    onSuccess: onAccepted,
    onError: async (error) => {
      if (!uncertainReview(error)) {
        setDenied(true);
        await onReconcile();
      }
    },
  });
  const uncertain = mutation.isError && uncertainReview(mutation.error);
  const locked = mutation.isPending || uncertain;
  const changed =
    !allowed ||
    !current ||
    current.version !== item.version ||
    current.analysisRunId !== item.analysisRunId ||
    current.snapshotVersion !== item.snapshotVersion ||
    current.selectedChallengeId !== null ||
    ('dismissed' in current && current.dismissed) ||
    ('state' in current && current.state !== 'allowed');
  const symbol = currencySymbol(chosenCurrency);
  const minutesValue = Number(minutes);
  const selectedDurationChip = DURATION_CHIPS.find((value) => value === minutesValue);
  const selectedGoalChip = GOAL_CHIPS.find((value) => value === decimal);

  return (
    <Dialog
      open
      className="accept-sheet"
      title={attempt ? 'Confirm challenge terms' : 'Configure challenge'}
      description="Accept one idea from this round. Challenges from other rounds are kept."
      onDismiss={() => {
        if (!locked) onDismiss();
      }}
    >
      <p className="review-dialog-text accept-sheet__quote">
        {allowed ? item.text : 'The source is currently unavailable. Refresh before reviewing it.'}
      </p>
      {changed && !uncertain ? (
        <p role="alert">
          This idea or result changed. Close this dialog, refresh and review again.
        </p>
      ) : null}
      {inputError || mutation.error ? (
        <p role="alert">{reviewMessage(inputError ?? mutation.error)}</p>
      ) : null}
      {!attempt ? (
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setInputError(null);
            const nextErrors: { goal?: string; duration?: string } = {};
            const goalAmount = Number(decimal);
            if (decimal.trim() === '' || !Number.isFinite(goalAmount) || goalAmount <= 0) {
              nextErrors.goal = 'Enter a funding goal greater than 0.';
            }
            const wholeMinutes = Math.round(Number(minutes));
            if (!Number.isFinite(wholeMinutes) || wholeMinutes < 1) {
              nextErrors.duration = 'Enter a funding duration in whole minutes (1 or more).';
            }
            setFieldErrors(nextErrors);
            if (nextErrors.goal || nextErrors.duration) return;
            try {
              setAttempt(
                client.prepare(page, item, {
                  decimal,
                  currency: chosenCurrency,
                  seconds: String(wholeMinutes * 60),
                  policy: policy ?? null,
                  extensionAccepted: consentedPolicy === policy,
                }),
              );
            } catch (error) {
              setInputError(error);
            }
          }}
        >
          <div className="ds-field accept-sheet__field">
            <span className="ds-field__label">Funding goal</span>
            <div className="accept-sheet__chips" role="group" aria-label="Suggested goals">
              {GOAL_CHIPS.map((pick) => (
                <button
                  key={pick}
                  type="button"
                  className={
                    'accept-sheet__chip' +
                    (!goalCustom && selectedGoalChip === pick ? ' is-selected' : '')
                  }
                  aria-pressed={!goalCustom && selectedGoalChip === pick}
                  onClick={() => {
                    setGoalCustom(false);
                    setDecimal(pick);
                    setFieldErrors((current) => {
                      const next = { ...current };
                      delete next.goal;
                      return next;
                    });
                  }}
                >
                  {symbol}
                  {pick}
                </button>
              ))}
              <button
                type="button"
                className={'accept-sheet__chip' + (goalCustom ? ' is-selected' : '')}
                aria-pressed={goalCustom}
                onClick={() => setGoalCustom(true)}
              >
                Custom
              </button>
            </div>
            <div className="accept-sheet__goal-row">
              <span className="accept-sheet__goal-symbol" aria-hidden="true">
                {symbol}
              </span>
              <input
                className="ds-input accept-sheet__goal-input"
                inputMode="decimal"
                autoComplete="off"
                value={decimal}
                onChange={(event) => {
                  setGoalCustom(true);
                  setDecimal(event.target.value);
                  setFieldErrors((current) => {
                    const next = { ...current };
                    delete next.goal;
                    return next;
                  });
                }}
                placeholder="e.g. 25.50"
                aria-required="true"
                aria-invalid={fieldErrors.goal ? true : undefined}
                aria-describedby={fieldErrors.goal ? 'accept-goal-error' : undefined}
                aria-label="Funding goal amount"
              />
            </div>
            {fieldErrors.goal ? (
              <p id="accept-goal-error" className="ds-field__error" role="alert">
                {fieldErrors.goal}
              </p>
            ) : null}
            <div className="accept-sheet__currency">
              {currencyOpen && currencies.length > 1 ? (
                <MenuSelect
                  value={chosenCurrency}
                  aria-label="Currency"
                  options={currencies.map((value) => ({ value, label: value }))}
                  onChange={(next) => {
                    setCurrency(next);
                    setCurrencyOpen(false);
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="accept-sheet__currency-toggle"
                  onClick={() => setCurrencyOpen(true)}
                  disabled={currencies.length <= 1}
                >
                  {chosenCurrency || 'EUR'}
                  {currencies.length > 1 ? ' · Change' : ''}
                </button>
              )}
            </div>
          </div>

          <div className="ds-field accept-sheet__field">
            <span className="ds-field__label">Funding duration</span>
            <div className="accept-sheet__chips" role="group" aria-label="Suggested durations">
              {DURATION_CHIPS.map((pick) => (
                <button
                  key={pick}
                  type="button"
                  className={
                    'accept-sheet__chip' +
                    (!durationCustom && selectedDurationChip === pick ? ' is-selected' : '')
                  }
                  aria-pressed={!durationCustom && selectedDurationChip === pick}
                  onClick={() => {
                    setDurationCustom(false);
                    setMinutes(String(pick));
                    setFieldErrors((current) => {
                      const next = { ...current };
                      delete next.duration;
                      return next;
                    });
                  }}
                >
                  {pick} min
                </button>
              ))}
              <button
                type="button"
                className={'accept-sheet__chip' + (durationCustom ? ' is-selected' : '')}
                aria-pressed={durationCustom}
                onClick={() => setDurationCustom(true)}
              >
                Custom
              </button>
            </div>
            {durationCustom ? (
              <label className="accept-sheet__minutes">
                <span className="sr-only">Custom duration in minutes</span>
                <input
                  className="ds-input"
                  inputMode="numeric"
                  value={minutes}
                  onChange={(event) => {
                    setMinutes(event.target.value);
                    setFieldErrors((current) => {
                      const next = { ...current };
                      delete next.duration;
                      return next;
                    });
                  }}
                  placeholder="e.g. 12"
                  aria-required="true"
                  aria-invalid={fieldErrors.duration ? true : undefined}
                  aria-describedby={
                    fieldErrors.duration ? 'accept-duration-error' : 'accept-duration-hint'
                  }
                />
                <span className="accept-sheet__minutes-suffix">min</span>
              </label>
            ) : (
              <input type="hidden" value={minutes} readOnly />
            )}
            {fieldErrors.duration ? (
              <p id="accept-duration-error" className="ds-field__error" role="alert">
                {fieldErrors.duration}
              </p>
            ) : durationCustom ? (
              <p id="accept-duration-hint" className="ds-field__hint">
                Whole minutes, 1 or more
              </p>
            ) : null}
          </div>

          {policyRead.isPending ? <p role="status">Checking current acceptance policy…</p> : null}
          {policyRead.isError ? (
            <>
              <p role="alert">Current acceptance policy is unavailable.</p>
              <Button tone="secondary" onClick={() => void policyRead.refetch()}>
                Retry policy check
              </Button>
            </>
          ) : null}
          {policyRead.isSuccess && !policy ? <p>Challenge acceptance is not configured.</p> : null}
          {policy && !currencies.length ? (
            <p>The configured currencies are not supported by this form.</p>
          ) : null}
          {policy?.extensionPolicy ? (
            <>
              <p>{policy.extensionPolicy.disclosure}</p>
              <label className="review-policy-check">
                <input
                  type="checkbox"
                  checked={consentedPolicy === policy}
                  onChange={(event) => setConsentedPolicy(event.target.checked ? policy : null)}
                />
                <span>
                  I understand and accept this funding extension policy (
                  {policy.extensionPolicy.version}).
                </span>
              </label>
            </>
          ) : null}
          <div className="review-actions">
            <Button tone="secondary" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                changed ||
                !limits ||
                policyRead.isError ||
                Boolean(policy?.extensionPolicy && consentedPolicy !== policy)
              }
            >
              Review exact terms
            </Button>
          </div>
        </form>
      ) : (
        <>
          <dl className="review-terms">
            <dt>Funding goal</dt>
            <dd>{moneyDisplay(attempt.input.goal.amountMinor, attempt.input.goal.currency)}</dd>
            <dt>Funding duration</dt>
            <dd>{minutesLabel(attempt.input.fundingDurationSeconds)}</dd>
            {attempt.input.extensionPolicyVersion ? (
              <>
                <dt>Accepted extension disclosure</dt>
                <dd>
                  {attempt.extensionDisclosure} ({attempt.input.extensionPolicyVersion})
                </dd>
              </>
            ) : null}
          </dl>
          {uncertain ? (
            <p role="status">
              Acceptance is unconfirmed. Keep this screen open. A deliberate retry sends the same
              terms and request identity; it cannot create a second operation. Reloading can lose
              this in-memory receipt.
            </p>
          ) : null}
          <div className="review-actions">
            <Button tone="secondary" disabled={locked} onClick={onDismiss}>
              Back to review
            </Button>
            {!denied && (
              <Button
                busy={mutation.isPending}
                disabled={!uncertain && changed}
                onClick={() => mutation.mutate(attempt)}
              >
                {uncertain ? 'Retry same acceptance' : 'Confirm acceptance'}
              </Button>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
