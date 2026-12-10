import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  Copy,
  ExternalLink,
  LifeBuoy,
  MessageSquareText,
  MessagesSquare,
  Users,
  Lightbulb,
  PartyPopper,
  X,
} from 'lucide-react';
import { moneyDisplay } from '@/design-system/money-display';
import { NavigationLink } from '@/design-system/navigation-link';
import { showToast } from '@/design-system/toast-store';
import { Tooltip } from '@/design-system/tooltip';
import {
  createReportingClient,
  publicPaymentLink,
  type AnalyticsRead,
  type ChallengeDto,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { localTime } from '@/shared/creator-time';
import {
  challengeJourney,
  moneyParts,
  windowProgress,
  type ChallengeAction,
  type ChallengeTone,
} from './challenge-model';

/** Raised against the goal as a ring, with the percentage in the middle. */
export function GoalRing({ percent, tone }: { percent: number; tone: ChallengeTone }) {
  const radius = 52;
  const length = 2 * Math.PI * radius;
  return (
    <div className="cd-ring" data-tone={tone}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="cd-ring__track" cx="60" cy="60" r={radius} />
        <circle
          className="cd-ring__value"
          cx="60"
          cy="60"
          r={radius}
          strokeDasharray={length}
          strokeDashoffset={length * (1 - percent / 100)}
        />
      </svg>
      <span className="cd-ring__label">
        <strong>{percent}%</strong>
        <small>of goal</small>
      </span>
    </div>
  );
}

/** The challenge's life so far, as four steps with their real times. */
export function Journey({
  challenge,
  serverTime,
  streamEnded = false,
}: {
  challenge: ChallengeDto;
  serverTime: string;
  streamEnded?: boolean;
}) {
  const steps = challengeJourney(challenge, serverTime, streamEnded);
  return (
    <ol className="cd-journey" aria-label="Challenge timeline">
      {steps.map((step) => (
        <li key={step.key} className="cd-journey__step" data-state={step.state}>
          <span className="cd-journey__dot" aria-hidden="true">
            {step.state === 'done' ? (
              <Check size={14} strokeWidth={3} />
            ) : step.state === 'missed' ? (
              <X size={14} strokeWidth={3} />
            ) : null}
          </span>
          <span className="cd-journey__label">{step.label}</span>
          <span className="cd-journey__time">
            {step.at && step.state !== 'upcoming'
              ? localTime(step.at)
              : step.state === 'missed'
                ? '—'
                : 'Not yet'}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** How much of the funding window has passed, and where the goal was reached in it. */
export function FundingWindowBar({
  challenge,
  serverTime,
}: {
  challenge: ChallengeDto;
  serverTime: string;
}) {
  const { elapsed, goal, original } = windowProgress(challenge, serverTime);
  const minutes = Math.round(challenge.terms.fundingDurationSeconds / 60);
  return (
    <div className="cd-window">
      <div
        className="cd-window__track"
        role="img"
        aria-label={`${elapsed}% of the funding window has passed`}
      >
        <span className="cd-window__fill" style={{ width: `${elapsed}%` }} />
        {original !== null ? (
          <span
            className="cd-window__mark cd-window__mark--extended"
            style={{ left: `${original}%` }}
          />
        ) : null}
        {goal !== null ? (
          <span className="cd-window__mark cd-window__mark--goal" style={{ left: `${goal}%` }}>
            <span>Goal</span>
          </span>
        ) : null}
      </div>
      <div className="cd-window__scale">
        <span>Picked</span>
        <span>
          {minutes} min window{original !== null ? ' · extended' : ''}
        </span>
        <span>Closes</span>
      </div>
    </div>
  );
}

/** Where the money ended up, as one stacked bar with a legend. */
export function MoneyBreakdown({ challenge }: { challenge: ChallengeDto }) {
  const parts = moneyParts(challenge);
  const currency = challenge.terms.goal.currency;
  const total = parts.reduce((sum, part) => sum + part.minor, 0n);
  if (total === 0n) return <p className="cd-empty">No payments yet.</p>;
  return (
    <div className="cd-money">
      <div className="cd-money__bar" aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.key}
            data-part={part.key}
            style={{ flexGrow: Number((part.minor * 1000n) / total) || 1 }}
          />
        ))}
      </div>
      <ul className="cd-money__legend">
        {parts.map((part) => (
          <li key={part.key} data-part={part.key}>
            <Tooltip label={part.hint}>
              <span className="cd-money__name" tabIndex={0}>
                {part.label}
              </span>
            </Tooltip>
            <strong>{moneyDisplay(part.minor.toString(), currency)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Metric = AnalyticsRead['data']['observedChatMessages'];
const count = (metric: Metric | undefined) =>
  metric && metric.availability !== 'unavailable' && metric.value !== null
    ? metric.value.toLocaleString('en')
    : '—';

/** What chat looked like in the collection this challenge came from. */
export function ChatOrigin({
  session,
  scope,
  roundId,
}: {
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
  roundId: string;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const query = useQuery({
    queryKey: scope.key(['round-analytics', roundId]),
    queryFn: ({ signal }) => client.analytics(roundId, signal),
    retry: false,
  });
  const data = !query.isError ? query.data?.data : undefined;
  const ideas = data?.safeSuggestionCount;
  const others =
    ideas && ideas.availability !== 'unavailable' && ideas.value !== null && ideas.value > 1
      ? ideas.value - 1
      : null;
  const stats: [string, Metric | undefined, typeof Users][] = [
    ['Ideas sent', data?.eligibleSubmissions, Lightbulb],
    ['Viewers who joined in', data?.uniqueSubmitters, Users],
    ['Chat messages', data?.observedChatMessages, MessagesSquare],
  ];
  if (query.isError)
    return <p className="cd-empty">Chat numbers aren’t available for this collection.</p>;
  return (
    <div className="cd-origin" aria-busy={query.isPending}>
      {others !== null ? (
        <p className="cd-origin__lead">
          Chosen over <strong>{others}</strong> other {others === 1 ? 'idea' : 'ideas'}
        </p>
      ) : null}
      <ul className="cd-origin__stats">
        {stats.map(([label, metric, Icon]) => (
          <li key={label}>
            <Icon size={16} aria-hidden="true" />
            <strong>{query.isPending ? '…' : count(metric)}</strong>
            <span>{label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Icon buttons for the actions that fit the challenge's state; each explains itself on hover. */
export function ChallengeQuickActions({
  challenge,
  actions,
  detailHref,
  compact = false,
}: {
  challenge: ChallengeDto;
  actions: ChallengeAction[];
  /** In lists: where "declare completion" leads (the challenge page holds the dialog). */
  detailHref?: string;
  compact?: boolean;
}) {
  const link = publicPaymentLink(challenge);
  const iconSize = compact ? 15 : 18;
  const copy = async (value: string, title: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast({ title });
    } catch {
      showToast({
        title: 'Clipboard access is unavailable',
        body: 'Open the public page to copy its address.',
        tone: 'error',
      });
    }
  };
  return (
    <div
      className={'cd-actions' + (compact ? ' cd-actions--compact' : '')}
      role="group"
      aria-label="Challenge actions"
    >
      {detailHref && actions.includes('declare') ? (
        <Tooltip label="Funded: declare completion">
          <a className="cd-icon cd-icon--primary" href={detailHref} aria-label="Declare completion">
            <PartyPopper size={iconSize} aria-hidden="true" />
          </a>
        </Tooltip>
      ) : null}
      {actions.includes('open_public') && link ? (
        <Tooltip label="Open public page">
          <a className="cd-icon" href={link.path} aria-label="Open public page">
            <ExternalLink size={iconSize} aria-hidden="true" />
          </a>
        </Tooltip>
      ) : null}
      {actions.includes('copy_link') && link ? (
        <Tooltip label="Copy payment link">
          <button
            type="button"
            className="cd-icon"
            aria-label="Copy payment link"
            onClick={() => void copy(link.shareUrl, 'Payment link copied')}
          >
            <Copy size={iconSize} aria-hidden="true" />
          </button>
        </Tooltip>
      ) : null}
      {actions.includes('copy_chat') && link ? (
        <Tooltip label="Copy chat message with link">
          <button
            type="button"
            className="cd-icon"
            aria-label="Copy chat message with link"
            onClick={() =>
              void copy('Support the challenge: ' + link.shareUrl, 'Chat message copied')
            }
          >
            <MessageSquareText size={iconSize} aria-hidden="true" />
          </button>
        </Tooltip>
      ) : null}
      {actions.includes('help') ? (
        <Tooltip label="Get help with this challenge">
          <span className="cd-icon-wrap">
            <NavigationLink
              to={'/support?context=challenge&resource=' + challenge.id}
              className="cd-icon"
            >
              <LifeBuoy size={iconSize} aria-hidden="true" />
              <span className="cd-hidden">Get help with this challenge</span>
            </NavigationLink>
          </span>
        </Tooltip>
      ) : null}
    </div>
  );
}
