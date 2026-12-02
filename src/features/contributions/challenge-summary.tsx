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

function PlatformMark({ provider }: { provider: string }) {
  const label = provider === 'youtube' ? 'YouTube' : provider === 'kick' ? 'Kick' : 'Twitch';
  return (
    <span className={'contribution-platform contribution-platform--' + provider} title={label}>
      <span className="visually-hidden">{label}</span>
      {provider === 'youtube' ? (
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            fill="currentColor"
            d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.5 31.5 0 0 0 0 12a31.5 31.5 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.5 31.5 0 0 0 24 12a31.5 31.5 0 0 0-.5-5.8zM9.8 15.5v-7l6.3 3.5-6.3 3.5z"
          />
        </svg>
      ) : provider === 'kick' ? (
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            fill="currentColor"
            d="M3 3h5.2v6.3L14.5 3H21l-7.2 7.5L21 21h-6.5l-6.3-7.2V21H3V3z"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
          <path
            fill="currentColor"
            d="M11.6 1.2 8.9 3.9l3.4 3.4 2.7-2.7-3.4-3.4zm-7 4.7L2 8.5l3.4 3.4 2.6-2.7-3.4-3.3zm14 0-3.4 3.3 2.6 2.7L21.2 8.5l-2.6-2.6zM12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4zm-7.4 4.7-3.4 3.4 2.6 2.6 3.4-3.4-2.6-2.6zm14.8 0-2.6 2.6 3.4 3.4 2.6-2.6-3.4-3.4zM12 16.1l-3.4 3.4 2.6 2.6 1.4-1.4 1.4 1.4 2.6-2.6-3.4-3.4-.6.6-.6-.6z"
          />
        </svg>
      )}
    </span>
  );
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
  const platform = value.authors.find((author) => author.provider)?.provider ?? null;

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
            {platform ? <PlatformMark provider={platform} /> : null}
          </div>
        </div>
      </div>

      <h1 className="contribution-challenge">{challengeText}</h1>

      <div className="contribution-progress-card">
        <div className="contribution-progress-card__top">
          <p className="contribution-raised">
            <span className="contribution-raised__current">
              {formatGoalMoney(value.funding.eligibleGross, currency)}
            </span>
            <span className="contribution-raised__goal">
              of {formatGoalMoney(value.terms.goal.amountMinor, currency)}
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
