import { useEffect, useState } from 'react';
import { moneyDisplay } from '@/design-system/money-display';
import { fundingPercent, type PublicChallengeDto } from '@/services/contributions/index';

import { fundingLabel } from './funding-label';

function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function ChallengeSummary({
  value,
  serverTime,
  updatedAt,
}: {
  value: PublicChallengeDto;
  serverTime: string;
  updatedAt: number;
}) {
  const [browserTime, setBrowserTime] = useState(() => Date.now());
  const deadline = Date.parse(
    value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt,
  );
  const seconds = Math.max(
    0,
    Math.ceil((deadline - Date.parse(serverTime) - Math.max(0, browserTime - updatedAt)) / 1000),
  );
  const counting = value.funding.state === 'pending' && seconds > 0;
  useEffect(() => {
    if (!counting) return;
    const interval = window.setInterval(() => setBrowserTime(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [counting]);
  const currency = value.terms.goal.currency;
  const percent = fundingPercent(value);
  const label = fundingLabel(value, seconds);
  const creator = value.contentAvailability === 'available' ? value.creator.displayName : null;
  const initial = creator?.trim().charAt(0).toUpperCase() || '?';
  const challengeText =
    value.contentAvailability === 'available' ? value.terms.text : 'Challenge content unavailable';
  const live = value.funding.state === 'pending';

  return (
    <header className="contribution-heading contribution-summary">
      <div className="contribution-streamer">
        <span className="contribution-avatar" aria-hidden="true">
          {initial}
        </span>
        <div className="contribution-streamer__meta">
          {creator ? <p className="contribution-creator">{creator}</p> : null}
          <div className="contribution-streamer__badges">
            {live ? <span className="contribution-live">Live</span> : null}
          </div>
        </div>
      </div>

      <h1 className="contribution-challenge">{challengeText}</h1>

      <div className="contribution-progress-card">
        <div className="contribution-progress-card__top">
          <p className="contribution-raised">
            <span className="contribution-raised__current">
              {moneyDisplay(value.funding.eligibleGross, currency)}
            </span>
            <span className="contribution-raised__goal">
              of {moneyDisplay(value.terms.goal.amountMinor, currency)}
            </span>
          </p>
          {counting ? (
            <p className="contribution-timer" aria-label={`${formatClock(seconds)} left`}>
              <span className="contribution-timer__digits">{formatClock(seconds)}</span>
              <span className="contribution-timer__label">left</span>
            </p>
          ) : null}
        </div>
        <div className="contribution-progress-track" aria-hidden="true">
          <div className="contribution-progress-fill" style={{ width: `${percent}%` }} />
        </div>
        <progress
          className="contribution-progress-native"
          max={100}
          value={percent}
          aria-label="Funding progress"
        />
        <p className="contribution-progress-status" role="status">
          {label}
        </p>
      </div>
    </header>
  );
}
