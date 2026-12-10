import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Clock3, Coins, Flag, PartyPopper, RefreshCw, UserRound } from 'lucide-react';
import { Badge } from '@/design-system/badge';
import { Button } from '@/design-system/button';
import { NavigationLink } from '@/design-system/navigation-link';
import { Tooltip } from '@/design-system/tooltip';
import { moneyDisplay } from '@/design-system/money-display';

import {
  canDeclare,
  defaultReportingZone,
  type ChallengeDto,
  type DeclarationAttempt,
  type ReportingClient,
  type SummaryRead,
} from '@/services/reporting/index';
import type { CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import { DeclarationDialog } from './declaration-dialog';
import { PublicChallengeActions } from './public-challenge-actions';
import {
  activityText,
  challengeActivity,
  clockText,
  fundedPercent,
  remainingToGoal,
} from './dashboard-model';
import { creatorTime, timeAgo } from '@/shared/creator-time';

const activityIcon = {
  challenge_accepted: Flag,
  provider_success_reference: Coins,
  goal_recognized: PartyPopper,
  streamer_declared: CircleCheck,
} as const;

/** Server deadline minus server time, counted down locally from the moment of the read. */
function FundingClock({ deadline, serverTime }: { deadline: string; serverTime: string }) {
  const remaining = Date.parse(deadline) - Date.parse(serverTime);
  const [start] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setInterval(() => {
      const next = performance.now() - start;
      setElapsed(next);
      if (next >= remaining) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [remaining, start]);
  const left = remaining - elapsed;
  return (
    <Tooltip label={'Funding closes ' + creatorTime(deadline)}>
      <time
        dateTime={deadline}
        tabIndex={0}
        className={'live-challenge__clock' + (left > 0 && left <= 60_000 ? ' is-urgent' : '')}
      >
        {left > 0 ? clockText(left) + ' left' : 'Funding closed'}
      </time>
    </Tooltip>
  );
}

function ChallengeActivity({
  challenge,
  activity,
  serverTime,
}: {
  challenge: ChallengeDto;
  activity: SummaryRead | undefined;
  serverTime: string;
}) {
  const items = activity ? challengeActivity(activity.data.recentActivity.items, challenge.id) : [];
  const now = Date.parse(serverTime);
  return (
    <div className="live-challenge__activity">
      <h4 className="live-challenge__activity-title">Activity</h4>
      {items.length ? (
        <ol className="live-challenge__feed">
          {items.map((item) => {
            const Icon = activityIcon[item.kind];
            return (
              <li key={item.id} data-kind={item.kind}>
                <span className="live-challenge__feed-icon" aria-hidden="true">
                  <Icon size={14} />
                </span>
                <span>{activityText[item.kind]}</span>
                <time dateTime={item.occurredAt} title={creatorTime(item.occurredAt)}>
                  {timeAgo(Date.parse(item.occurredAt), now)}
                </time>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="live-challenge__quiet">
          {activity
            ? 'No contributions yet. Share the payment link with chat to get things moving.'
            : 'Loading activity…'}
        </p>
      )}
    </div>
  );
}

function ChallengeCard({
  challenge,
  serverTime,
  lead,
  activity,
  onDeclare,
}: {
  challenge: ChallengeDto;
  serverTime: string;
  lead: boolean;
  activity: SummaryRead | undefined;
  onDeclare: (challenge: ChallengeDto) => void;
}) {
  const currency = challenge.terms.goal.currency;
  const goal = challenge.terms.goal.amountMinor;
  const raised = challenge.funding.eligibleGross;
  const funded = challenge.funding.state === 'funded';
  const ready = canDeclare(challenge);
  const percent = funded ? 100 : fundedPercent(raised, goal);
  const paused = !funded && !challenge.funding.checkoutAvailability.available;
  const deadline = challenge.fundingWindow?.effectiveClosesAt ?? challenge.terms.fundingClosesAt;
  const author = challenge.authors.find((row) => row.displayName)?.displayName ?? null;
  const visible = challenge.contentAvailability === 'available';
  const titleId = 'live-challenge-' + challenge.id;
  return (
    <article
      className={'live-challenge' + (lead ? ' live-challenge--lead' : '')}
      data-state={funded ? 'funded' : paused ? 'paused' : 'pending'}
      aria-labelledby={titleId}
    >
      <div className="live-challenge__main">
        <div className="live-challenge__badges">
          <span className="live-challenge__live">
            <span className="live-challenge__dot" aria-hidden="true" />
            Live on stream
          </span>
          <Badge tone={funded ? 'success' : paused ? 'warning' : 'neutral'} size="sm">
            {funded ? 'Goal reached' : paused ? 'Checkout paused' : 'Collecting funds'}
          </Badge>
        </div>
        <h3 id={titleId}>
          <NavigationLink to={'/challenges/' + challenge.id}>
            {visible
              ? (challenge.terms.text ?? 'Challenge content unavailable')
              : 'Challenge content unavailable'}
          </NavigationLink>
        </h3>
        <div className="live-challenge__meta">
          {author ? (
            <span className="live-challenge__chip">
              <UserRound size={14} aria-hidden="true" />
              {author}
            </span>
          ) : null}
          {funded ? null : (
            <span className="live-challenge__chip">
              <Clock3 size={14} aria-hidden="true" />
              <FundingClock deadline={deadline} serverTime={serverTime} />
            </span>
          )}
        </div>
      </div>

      <div className="live-challenge__funding">
        <div className="live-challenge__amounts">
          <div>
            <span className="live-challenge__label">Raised so far</span>
            <strong className="live-challenge__raised">{moneyDisplay(raised, currency)}</strong>
          </div>
          <span className="live-challenge__goal">Goal {moneyDisplay(goal, currency)}</span>
        </div>
        <div
          className="live-challenge__bar"
          role="progressbar"
          aria-label={`Funding progress for ${visible ? (challenge.terms.text ?? 'this challenge') : 'this challenge'}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${percent}% of the goal`}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <p className="live-challenge__progress-note">
          {funded
            ? 'Goal reached. Do it on stream, then mark it completed.'
            : `${percent}% · ${moneyDisplay(remainingToGoal(raised, goal), currency)} to go`}
        </p>
        {paused ? (
          <p className="live-challenge__warning" role="status">
            Viewers cannot pay right now. Check payout settings or open the challenge for details.
          </p>
        ) : null}
        <div className="live-challenge__actions">
          {ready ? (
            <Button onClick={() => onDeclare(challenge)}>
              <CircleCheck size={16} aria-hidden="true" />
              Mark as completed
            </Button>
          ) : null}
          <NavigationLink to={'/challenges/' + challenge.id} className="live-challenge__open">
            Open challenge
          </NavigationLink>
        </div>
      </div>

      {lead && !funded ? (
        <div className="live-challenge__share">
          <PublicChallengeActions challenge={challenge} />
        </div>
      ) : null}
      {lead ? (
        <ChallengeActivity challenge={challenge} activity={activity} serverTime={serverTime} />
      ) : null}
    </article>
  );
}

/**
 * Every challenge still on stream, newest first: open funding windows and funded ones waiting
 * for the streamer's declaration. Each keeps its own deadline, currency and status.
 */
export function LiveChallenges({
  client,
  scope,
  challenges,
  serverTime,
  checking,
  error,
  onCheck,
}: {
  client: ReportingClient;
  scope: CreatorSnapshot['scope'];
  challenges: ChallengeDto[];
  serverTime: string;
  checking: boolean;
  error: unknown;
  onCheck: () => void;
}) {
  const input = useMemo(() => ({ timeZone: defaultReportingZone() }), []);
  const activity = useQuery({
    queryKey: scope.key(['dashboard', 'home-activity', input]),
    queryFn: ({ signal }) => client.summary(input, signal),
    enabled: challenges.length > 0,
    retry: false,
  });
  const [selected, setSelected] = useState<{
    challenge: ChallengeDto;
    attempt: DeclarationAttempt;
  } | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [declared, setDeclared] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  if (!challenges.length && !declared && !error) return null;
  return (
    <section className="live-challenges" aria-labelledby="live-challenges-title">
      <header className="live-challenges__head">
        <h2 id="live-challenges-title" ref={heading} tabIndex={-1}>
          {challenges.length > 1 ? 'Live challenges' : 'Live challenge'}
        </h2>
        {challenges.length > 1 ? <Badge size="sm">{challenges.length}</Badge> : null}
        <Tooltip label="Ask the server for the latest funding status">
          <Button tone="quiet" busy={checking} onClick={onCheck} className="live-challenges__check">
            <RefreshCw size={15} aria-hidden="true" />
            Check funding
          </Button>
        </Tooltip>
      </header>
      <ReportProblem error={error} />
      <ReportProblem error={problem} />
      {declared && !challenges.length ? (
        <p className="live-challenges__done" role="status">
          <PartyPopper size={18} aria-hidden="true" />
          Challenge marked as completed. Start the next collection when you are ready.
        </p>
      ) : null}
      {challenges.map((challenge, index) => (
        <ChallengeCard
          key={challenge.id}
          challenge={challenge}
          serverTime={serverTime}
          lead={index === 0}
          activity={activity.data}
          onDeclare={(value) => {
            try {
              setProblem(null);
              setSelected({ challenge: value, attempt: client.prepare(value) });
            } catch (caught) {
              setProblem(caught);
            }
          }}
        />
      ))}
      {selected ? (
        <DeclarationDialog
          client={client}
          challenge={selected.challenge}
          current={challenges.find((item) => item.id === selected.challenge.id)}
          attempt={selected.attempt}
          available={!checking}
          onDismiss={() => setSelected(null)}
          onReconcile={() => Promise.resolve(onCheck())}
          onSuccess={() => {
            setSelected(null);
            setDeclared(true);
            void scope.queryClient.invalidateQueries({
              queryKey: scope.key(['challenge-history']),
            });
            void scope.queryClient.invalidateQueries({ queryKey: scope.key(['dashboard']) });
            heading.current?.focus();
          }}
        />
      ) : null}
    </section>
  );
}
