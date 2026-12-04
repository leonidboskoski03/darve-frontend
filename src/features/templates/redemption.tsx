import { useEffect, useRef, useState } from 'react';
import { Button } from '@/design-system/button';
import { coinAmount } from '@/services/coins/index';
import type { TemplateClient, RedemptionState } from '@/services/templates/index';
import { catalogueTemplate } from '@/entities/overlay-template/index';
import './templates.css';

export const displayNotice =
  'OBS display support pending. This template cannot currently be used in the Darve OBS display.';
export function Review({ client, state }: { client: TemplateClient; state: RedemptionState }) {
  const [confirmed, setConfirmed] = useState(false);
  const [now, setNow] = useState(Date.now);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    if (state.phase !== 'uncertain' || state.retryAt <= Date.now()) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.phase, state.retryAt]);
  const attempt = state.attempt;
  if (!attempt) return null;
  const pending = state.phase === 'pending',
    uncertain = state.phase === 'uncertain',
    sending = state.phase === 'sending';
  return (
    <section className="template-review" aria-labelledby="redemption-heading" aria-busy={sending}>
      <h2 id="redemption-heading" tabIndex={-1} ref={heading}>
        {pending
          ? 'Ownership verification pending'
          : uncertain
            ? 'Redemption result unconfirmed'
            : sending
              ? 'Submitting redemption…'
              : 'Review redemption'}
      </h2>
      <p>
        <strong>{attempt.name}</strong> · {coinAmount(attempt.input.amount)} coins
      </p>
      {attempt.templateId !== 'standalone' && (
        <p className="templates-warning">
          {catalogueTemplate(attempt.templateId, attempt.assetVersion)
            ? 'This build includes the card design. Availability and its verified descriptor are rechecked when selected.'
            : displayNotice}
        </p>
      )}
      {pending ? (
        <p role="status">
          The request was recorded. Refresh ownership to check verification. Do not start a
          replacement redemption.
        </p>
      ) : (
        <>
          {uncertain && (
            <p role="alert">
              Keep this page open. The result could not be confirmed. Refresh ownership, or
              deliberately retry only this same reviewed request. Do not start a replacement
              redemption.
            </p>
          )}
          <p>
            Ownership is permanent for this template, including future versions. Availability and
            OBS display support are separate. Coins are not a payment or cash balance.
          </p>
          <label className="template-confirmation">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={sending}
              onChange={(event) => setConfirmed(event.target.checked)}
            />
            <span>
              I reviewed the {coinAmount(attempt.input.amount)} coin cost and understand the current
              OBS display limitation.
            </span>
          </label>
          <div className="templates-actions">
            <Button
              disabled={!confirmed || sending || now < state.retryAt}
              onClick={() => {
                void client.redeem(confirmed).catch(() => undefined);
              }}
            >
              {sending ? 'Submitting…' : uncertain ? 'Retry same redemption' : 'Confirm redemption'}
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
                Cancel review
              </Button>
            )}
          </div>
          {uncertain && now < state.retryAt && (
            <p role="status">
              Wait {Math.ceil((state.retryAt - now) / 1000)} seconds before retrying this request.
            </p>
          )}
        </>
      )}
    </section>
  );
}
export function Outcome({ state }: { state: RedemptionState }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [state.phase]);
  if (!['rejected', 'confirmed'].includes(state.phase)) return null;
  const price = state.error?.code === 'PRICE_CHANGED';
  return (
    <section className="template-result" aria-labelledby="template-result-heading">
      <h2 ref={heading} tabIndex={-1} id="template-result-heading">
        {state.phase === 'confirmed'
          ? 'Ownership verified'
          : price
            ? 'Price changed — review again'
            : 'Redemption was not completed'}
      </h2>
      <p role="status">
        {state.phase === 'confirmed'
          ? 'The backend confirms ownership. Coin history shows recorded coin activity. OBS availability is shown separately.'
          : price
            ? 'No replacement request was sent. Refresh the catalogue and review its current price before confirming again.'
            : 'The server rejected this request. Refresh current coins, ownership and availability before making a new review.'}
      </p>
    </section>
  );
}
