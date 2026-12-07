import { useEffect, useRef, useState } from 'react';
import { Button } from '@/design-system/button';
import { coinAmount } from '@/services/coins/index';
import type { TemplateClient, RedemptionState } from '@/services/templates/index';
import { catalogueTemplate } from '@/entities/overlay-template/index';
import { redemptionTitle } from './redemption-title';
import './templates.css';

export const displayNotice = "OBS display support pending. This look can't be shown on stream yet.";
export function Review({
  client,
  state,
  bare = false,
}: {
  client: TemplateClient;
  state: RedemptionState;
  /** Inside a Dialog, which supplies the title and focus. */
  bare?: boolean;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!bare) heading.current?.focus();
  }, [bare]);
  useEffect(() => {
    if (state.phase !== 'uncertain' || state.retryAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.phase, state.retryAt]);
  const attempt = state.attempt;
  if (!attempt) return null;
  const supported =
    attempt.templateId === 'standalone' ||
    !!catalogueTemplate(attempt.templateId, attempt.assetVersion);
  const pending = state.phase === 'pending',
    uncertain = state.phase === 'uncertain',
    sending = state.phase === 'sending';
  return (
    <section
      className={'template-review' + (bare ? ' template-review--bare' : '')}
      aria-labelledby={bare ? undefined : 'redemption-heading'}
      aria-busy={sending}
    >
      {!bare && (
        <h2 id="redemption-heading" tabIndex={-1} ref={heading}>
          {redemptionTitle(state)}
        </h2>
      )}
      {!bare && (
        <p>
          <strong>{attempt.name}</strong> · {coinAmount(attempt.input.amount)} coins
        </p>
      )}
      {!supported && <p className="templates-warning">{displayNotice}</p>}
      {pending ? (
        <p role="status">
          {bare
            ? 'Unlocking… this usually takes a few seconds.'
            : 'Unlock recorded. Refresh ownership in a moment to check it. No need to unlock again.'}
        </p>
      ) : (
        <>
          {uncertain && (
            <p role="alert">
              We couldn&apos;t confirm this yet. Keep this page open, then refresh ownership or
              retry this same unlock. Don&apos;t start a new one.
            </p>
          )}
          <p>Yours for good, including future updates. Coins aren&apos;t real money.</p>
          <label className="template-confirmation">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={sending}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              I reviewed the cost: spend {coinAmount(attempt.input.amount)} coins
              {supported ? '.' : ", knowing it can't be shown on stream yet."}
            </span>
          </label>
          <div className="templates-actions">
            <Button
              disabled={!confirmed || sending || now < state.retryAt}
              onClick={() => {
                void client.redeem(confirmed).catch(() => undefined);
              }}
            >
              {sending
                ? 'Submitting…'
                : uncertain
                  ? 'Retry same redemption'
                  : bare
                    ? 'Unlock · ' + coinAmount(attempt.input.amount) + ' coins'
                    : 'Confirm redemption'}
            </Button>
            {state.phase === 'review' && (
              <Button
                tone="quiet"
                onClick={() => {
                  client.cancelReview();
                  window.requestAnimationFrame(() =>
                    document.getElementById('template-' + attempt.templateId)?.focus(),
                  );
                }}
              >
                {bare ? 'Cancel' : 'Cancel review'}
              </Button>
            )}
          </div>
          {uncertain && now < state.retryAt && (
            <p role="status">You can retry in {Math.ceil((state.retryAt - now) / 1000)} seconds.</p>
          )}
        </>
      )}
    </section>
  );
}
export function Outcome({ state, bare = false }: { state: RedemptionState; bare?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!bare) heading.current?.focus();
  }, [state.phase, bare]);
  if (!['rejected', 'confirmed'].includes(state.phase)) return null;
  const price = state.error?.code === 'PRICE_CHANGED';
  return (
    <section
      className={'template-result' + (bare ? ' template-result--bare' : '')}
      aria-labelledby={bare ? undefined : 'template-result-heading'}
    >
      {!bare && (
        <h2 ref={heading} tabIndex={-1} id="template-result-heading">
          {redemptionTitle(state)}
        </h2>
      )}
      <p role="status">
        {state.phase === 'confirmed'
          ? 'Pick it on the Overlay page to use it on stream.'
          : price
            ? 'The price changed. Check the new price, then try again.'
            : "This unlock didn't go through. Refresh and try again."}
      </p>
    </section>
  );
}
