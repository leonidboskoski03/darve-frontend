import { ArrowRight, PartyPopper, Play, X } from 'lucide-react';
import { Button } from '@/design-system/button';
import { IconButton } from '@/design-system/icon-button';
import { NavigationLink } from '@/design-system/navigation-link';
import { moneyDisplay } from '@/design-system/money-display';
import type { ChallengeDto } from '@/services/reporting/index';
import { creatorTime } from '@/shared/creator-time';

/** Moves focus to the dashboard's Start collection button, which lives in the collection stage. */
function focusStart() {
  const button = document.querySelector<HTMLButtonElement>('.dash-start__button');
  if (!button) return;
  button.scrollIntoView({ block: 'center', behavior: 'smooth' });
  button.focus({ preventScroll: true });
}

/**
 * The "just finished" stage: the challenge the streamer marked completed, what it raised,
 * and one obvious next step. Shown for a few hours after the declaration.
 */
export function CompletedChallenge({
  challenge,
  onHide,
}: {
  challenge: ChallengeDto;
  onHide: () => void;
}) {
  const currency = challenge.terms.goal.currency;
  const text =
    challenge.contentAvailability === 'available'
      ? (challenge.terms.text ?? 'Challenge content unavailable')
      : 'Challenge content unavailable';
  return (
    <section className="dash-done" aria-labelledby="dash-done-title">
      <span className="dash-done__icon" aria-hidden="true">
        <PartyPopper size={22} />
      </span>
      <div className="dash-done__body">
        <p className="dash-done__eyebrow">Challenge completed</p>
        <h2 id="dash-done-title">{text}</h2>
        <dl className="dash-done__facts">
          <div>
            <dt>Raised</dt>
            <dd>
              {moneyDisplay(challenge.funding.eligibleGross, currency)}
              <span> of {moneyDisplay(challenge.terms.goal.amountMinor, currency)}</span>
            </dd>
          </div>
          {challenge.performance.declaredAt ? (
            <div>
              <dt>Marked completed</dt>
              <dd>
                <time dateTime={challenge.performance.declaredAt}>
                  {creatorTime(challenge.performance.declaredAt)}
                </time>
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="dash-done__actions">
          <Button onClick={focusStart}>
            <Play size={16} aria-hidden="true" />
            Start next collection
          </Button>
          <NavigationLink to={'/challenges/' + challenge.id} className="dash-done__link">
            View challenge
            <ArrowRight size={15} aria-hidden="true" />
          </NavigationLink>
        </div>
      </div>
      <IconButton label="Hide completed challenge" onClick={onHide} className="dash-done__close">
        <X size={16} aria-hidden="true" />
      </IconButton>
    </section>
  );
}
