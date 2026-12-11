import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Checkbox } from '@/design-system/checkbox';
import { Dialog } from '@/design-system/dialog';
import { moneyDisplay } from '@/design-system/money-display';
import { NumberStepper } from '@/design-system/number-stepper';
import { SegmentedControl } from '@/design-system/segmented-control';
import type { CreatorSession } from '@/services/creator-session/index';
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
import { useReceivableCurrencies } from './receivable';
import './accept-dialog.css';

/** Shortcuts only: the creator can type any amount the policy allows. */
const QUICK_GOALS = [5, 10, 25, 50, 100];
const QUICK_MINUTES = [5, 10, 15, 30, 60];
const SYMBOLS: Record<string, string> = { EUR: '€', USD: '$' };

/** "10 min", "1 h 30 min", "45 s": how long viewers can fund it. */
function fundingTime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return (
    [hours ? `${hours} h` : '', minutes ? `${minutes} min` : '', rest ? `${rest} s` : '']
      .filter(Boolean)
      .join(' ') || '0 s'
  );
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
  session,
}: {
  client: SuggestionClient;
  page: ReviewPage;
  item: AcceptanceIdea;
  current: AcceptanceIdea | undefined;
  allowed: boolean;
  onDismiss: () => void;
  onAccepted: (value: AcceptedChallenge) => void;
  onReconcile: () => Promise<unknown>;
  session: CreatorSession;
}) {
  // Read when the dialog opens: the creator is signed in by then and the hint is fresh.
  const receivable = useReceivableCurrencies(session);
  const [decimal, setDecimal] = useState('');
  const [currency, setCurrency] = useState<string | null>(null);
  const [minutes, setMinutes] = useState('10');
  const [attempt, setAttempt] = useState<AcceptanceAttempt | null>(null);
  const [inputError, setInputError] = useState<unknown>(null);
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
  // Until the creator picks one, prefer a currency a ready payout account can receive.
  const preferred = currency ?? receivable?.find((value) => currencies.includes(value)) ?? 'EUR';
  const chosenCurrency = currencies.includes(preferred) ? preferred : (currencies[0] ?? '');
  const unreceivable =
    receivable !== null && !!chosenCurrency && !receivable.includes(chosenCurrency);
  const limits = policy?.currencies[chosenCurrency];
  const symbol = SYMBOLS[chosenCurrency] ?? chosenCurrency;
  const minMinutes = Math.max(1, Math.ceil((policy?.minimumFundingSeconds ?? 60) / 60));
  const maxMinutes = Math.max(minMinutes, Math.floor((policy?.maximumFundingSeconds ?? 3600) / 60));
  const goalShortcuts = limits
    ? QUICK_GOALS.filter(
        (value) =>
          BigInt(value * 100) >= BigInt(limits.minimumMinor) &&
          BigInt(value * 100) <= BigInt(limits.maximumMinor),
      )
    : [];
  const timeShortcuts = QUICK_MINUTES.filter((value) => value >= minMinutes && value <= maxMinutes);
  // A maximum far above any real goal says nothing useful, so only the minimum is shown.
  const goalRange = limits
    ? BigInt(limits.maximumMinor) <= 100_000_000n
      ? `${moneyDisplay(limits.minimumMinor, chosenCurrency)} – ${moneyDisplay(limits.maximumMinor, chosenCurrency)}`
      : `From ${moneyDisplay(limits.minimumMinor, chosenCurrency)}`
    : null;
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

  const idea = (
    <div className="accept-idea">
      <span className="accept-idea__rank">{'rank' in item ? `#${item.rank}` : 'Your call'}</span>
      <p>{allowed ? item.text : 'This idea is unavailable right now. Refresh and try again.'}</p>
    </div>
  );

  return (
    <Dialog
      open
      className="accept-dialog"
      title={attempt ? 'Confirm the challenge' : 'Set up the challenge'}
      onDismiss={() => {
        if (!locked) onDismiss();
      }}
    >
      <ol className="accept-steps" aria-label="Steps">
        <li data-state={attempt ? 'done' : 'active'}>Goal and time</li>
        <li data-state={attempt ? 'active' : 'pending'}>Confirm</li>
      </ol>
      {idea}
      {changed && !uncertain ? (
        <p role="alert" className="accept-alert">
          <TriangleAlert size={16} aria-hidden="true" />
          This idea changed. Close, refresh and pick it again.
        </p>
      ) : null}
      {inputError || mutation.error ? (
        <p role="alert" className="accept-alert">
          <TriangleAlert size={16} aria-hidden="true" />
          {reviewMessage(inputError ?? mutation.error)}
        </p>
      ) : null}
      {!attempt ? (
        <form
          className="accept-form"
          onSubmit={(event) => {
            event.preventDefault();
            setInputError(null);
            try {
              setAttempt(
                client.prepare(page, item, {
                  decimal,
                  currency: chosenCurrency,
                  seconds: /^\d+$/.test(minutes) ? String(Number(minutes) * 60) : minutes,
                  policy: policy ?? null,
                  extensionAccepted: consentedPolicy === policy,
                }),
              );
            } catch (error) {
              setInputError(error);
            }
          }}
        >
          <div className="accept-field">
            <div className="accept-field__head">
              <label htmlFor="accept-goal">Funding goal</label>
              {currencies.length > 1 ? (
                <SegmentedControl
                  label="Currency"
                  options={currencies.map((value) => ({ value, label: value }))}
                  value={chosenCurrency}
                  onChange={setCurrency}
                />
              ) : null}
            </div>
            <div className="accept-money">
              <span aria-hidden="true">{symbol}</span>
              <input
                id="accept-goal"
                className="ds-input"
                inputMode="decimal"
                autoComplete="off"
                value={decimal}
                onChange={(event) => setDecimal(event.target.value)}
                placeholder="0.00"
                aria-describedby="accept-goal-hint"
                required
              />
            </div>
            {goalShortcuts.length ? (
              <div className="accept-chips" aria-label="Quick goals">
                {goalShortcuts.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={decimal === `${value}.00` || decimal === String(value)}
                    onClick={() => setDecimal(`${value}.00`)}
                  >
                    {symbol}
                    {value}
                  </button>
                ))}
              </div>
            ) : null}
            <p id="accept-goal-hint" className="accept-hint">
              {goalRange ?? ' '}
            </p>
          </div>
          {unreceivable ? (
            <p role="alert" className="accept-alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>
                No payout account can receive {chosenCurrency} yet.{' '}
                {receivable?.length ? `Switch to ${receivable.join(' or ')}, or ` : ''}
                <a href="/account/payments">open payout settings</a>.
              </span>
            </p>
          ) : null}
          <div className="accept-field">
            <div className="accept-field__head">
              <label htmlFor="accept-time">Funding time</label>
            </div>
            <NumberStepper
              id="accept-time"
              value={minutes}
              onChange={setMinutes}
              min={minMinutes}
              max={maxMinutes}
              unit="min"
              describedBy="accept-time-hint"
            />
            {timeShortcuts.length ? (
              <div className="accept-chips" aria-label="Quick times">
                {timeShortcuts.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={minutes === String(value)}
                    onClick={() => setMinutes(String(value))}
                  >
                    {value === 60 ? '1 h' : `${value} min`}
                  </button>
                ))}
              </div>
            ) : null}
            <p id="accept-time-hint" className="accept-hint">
              How long viewers can fund it · {fundingTime(minMinutes * 60)} –{' '}
              {fundingTime(maxMinutes * 60)}
            </p>
          </div>
          {policyRead.isPending ? (
            <p role="status" className="accept-hint">
              Loading limits…
            </p>
          ) : null}
          {policyRead.isError ? (
            <p role="alert" className="accept-alert">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>Couldn’t load the challenge limits.</span>
              <Button tone="quiet" onClick={() => void policyRead.refetch()}>
                Try again
              </Button>
            </p>
          ) : null}
          {policyRead.isSuccess && !policy ? (
            <p role="alert" className="accept-alert">
              Challenges can’t be accepted yet.
            </p>
          ) : null}
          {policy && !currencies.length ? (
            <p role="alert" className="accept-alert">
              No supported currency is set up.
            </p>
          ) : null}
          {policy?.extensionPolicy ? (
            <div className="accept-rule">
              <p>{policy.extensionPolicy.disclosure}</p>
              <Checkbox
                checked={consentedPolicy === policy}
                onChange={(checked) => setConsentedPolicy(checked ? policy : null)}
              >
                I accept this extension rule
              </Checkbox>
            </div>
          ) : null}
          <div className="accept-actions">
            <Button tone="quiet" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={
                changed ||
                !limits ||
                unreceivable ||
                policyRead.isError ||
                Boolean(policy?.extensionPolicy && consentedPolicy !== policy)
              }
            >
              Continue
            </Button>
          </div>
        </form>
      ) : (
        <>
          <dl className="accept-summary">
            <div>
              <dt>Funding goal</dt>
              <dd>{moneyDisplay(attempt.input.goal.amountMinor, attempt.input.goal.currency)}</dd>
            </div>
            <div>
              <dt>Funding time</dt>
              <dd>{fundingTime(attempt.input.fundingDurationSeconds)}</dd>
            </div>
          </dl>
          {attempt.input.extensionPolicyVersion ? (
            <p className="accept-hint">Extension rule accepted: {attempt.extensionDisclosure}</p>
          ) : null}
          {uncertain ? (
            <p role="status" className="accept-alert">
              <TriangleAlert size={16} aria-hidden="true" />
              Not confirmed yet. Keep this open and try again. It can’t create a second challenge.
            </p>
          ) : null}
          <div className="accept-actions">
            <Button
              tone="quiet"
              disabled={locked}
              // After a refusal the list refreshed: close, so the creator reviews it again.
              onClick={() => (denied ? onDismiss() : setAttempt(null))}
            >
              Back
            </Button>
            {!denied && (
              <Button
                busy={mutation.isPending}
                disabled={!uncertain && changed}
                onClick={() => mutation.mutate(attempt)}
              >
                {uncertain ? 'Try again' : 'Accept challenge'}
              </Button>
            )}
          </div>
        </>
      )}
    </Dialog>
  );
}
