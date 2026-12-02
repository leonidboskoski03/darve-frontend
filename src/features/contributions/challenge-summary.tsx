import { useEffect, useState } from 'react';
import {
  contributionMoney,
  fundingPercent,
  type PublicChallengeDto,
} from '@/services/contributions/index';

import { fundingLabel } from './funding-label';

function formatClock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatGoalMoney(amountMinor: string, currency: string) {
  const minor = Number(amountMinor);
  if (!Number.isFinite(minor)) return contributionMoney(amountMinor, currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
    }).format(minor / 100);
  } catch {
    return contributionMoney(amountMinor, currency);
  }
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

  return (
    <header className="contribution-heading contribution-summary">
      <div className="contribution-profile">
        <span className="contribution-avatar" aria-hidden="true" data-initial={initial}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="8" r="3.6" fill="currentColor" />
            <path
              d="M5.5 18.5c1.6-3.2 3.9-4.8 6.5-4.8s4.9 1.6 6.5 4.8"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
        {creator && <p className="contribution-creator">{creator}</p>}
        <h1 className="contribution-viewer-text">{challengeText}</h1>
      </div>

      <div className="contribution-progress-card">
        <p className="contribution-raised">
          <span className="contribution-raised__current">
            {formatGoalMoney(value.funding.eligibleGross, currency)}
          </span>{' '}
          of {formatGoalMoney(value.terms.goal.amountMinor, currency)} goal
        </p>
        <div className="contribution-progress-track" aria-hidden="true">
          <div className="contribution-progress-fill" style={{ width: `${percent}%` }} />
          <span className="contribution-progress-thumb" style={{ left: `${percent}%` }} />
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
        <div className="contribution-progress-meta">
          {counting ? (
            <p className="contribution-timer">
              <span className="contribution-timer__icon" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <circle cx="8" cy="8.5" r="5.5" stroke="currentColor" strokeWidth="1.4" />
                  <path
                    d="M8 6v3l2 1.2"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M6 2.5h4"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span>{formatClock(seconds)} left</span>
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}
