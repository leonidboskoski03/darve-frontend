import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, PartyPopper, RadioTower } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { moneyDisplay } from '@/design-system/money-display';
import { ProviderMark } from '@/design-system/provider-mark';
import {
  createReportingClient,
  canDeclare,
  publicPaymentLink,
  type ChallengeDto,
  type DeclarationAttempt,
  type Declaration,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import { DeclarationDialog } from './declaration-dialog';
import { FundingCloseTime } from './funding-close-time';
import { timeToGoal } from './history-model';
import { challengeActions, challengeTone, toneLabel } from './challenge-model';
import {
  ChallengeQuickActions,
  ChatOrigin,
  FundingWindowBar,
  GoalRing,
  Journey,
  MoneyBreakdown,
} from './challenge-insights';
import { fundedPercent } from './dashboard-model';
import { useStreamEnded } from './stream-state';
import { localTime } from '@/shared/creator-time';
import './challenge.css';
import './reporting.css';
import './history.css';

const providerName = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick' } as const;

function authorLine(authors: { displayName: string | null }[]): string | null {
  if (authors.length === 0) return null;
  return authors.map((author) => author.displayName ?? 'Unnamed viewer').join(' · ');
}

export function ChallengeDetail({
  session,
  snapshot,
  id,
  backHref = '/challenges',
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  id: string;
  /** History page to return to. */
  backHref?: string;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const key = snapshot.scope.key(['challenge', id]);
  const [selected, setSelected] = useState<{
      challenge: ChallengeDto;
      attempt: DeclarationAttempt;
    } | null>(null),
    [recorded, setRecorded] = useState<Declaration | null>(null),
    [problem, setProblem] = useState<unknown>(null);
  const heading = useRef<HTMLHeadingElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    returnFocus = useRef(false);
  useEffect(() => {
    if (!selected && returnFocus.current) {
      (trigger.current && !trigger.current.disabled ? trigger.current : heading.current)?.focus();
      returnFocus.current = false;
    }
  }, [selected]);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => client.challenge(id, signal),
    retry: false,
    refetchInterval: ({ state }) =>
      !selected &&
      state.data?.data.funding.state === 'pending' &&
      !state.error &&
      state.dataUpdateCount <= 24
        ? 5_000
        : false,
  });
  const value = !query.isError ? query.data?.data : undefined;
  const onSuccess = (declaration: Declaration) => {
    setRecorded(declaration);
    setSelected(null);
    returnFocus.current = true;
    for (const prefix of [
      ['challenge', id],
      ['challenge-history'],
      ['dashboard'],
      ['round-analytics'],
      ['review-challenge'],
    ])
      void snapshot.scope.queryClient.invalidateQueries({ queryKey: snapshot.scope.key(prefix) });
  };
  const tone = value ? challengeTone(value) : 'pending';
  const streamEnded = useStreamEnded(session, snapshot.scope, value);
  const actions = value ? challengeActions(tone, publicPaymentLink(value) !== null) : [];
  const percent = value
    ? value.funding.state === 'funded'
      ? 100
      : fundedPercent(value.funding.eligibleGross, value.terms.goal.amountMinor)
    : 0;
  const authors = value ? authorLine(value.authors) : null;
  const pendingCheckouts = value?.funding.pendingCheckoutCount ?? 0;
  const reachedIn = value?.funding.goalReachedAt
    ? timeToGoal(value.acceptedAt, value.funding.goalReachedAt)
    : null;
  const currency = value?.terms.goal.currency ?? 'EUR';

  return (
    <div className="challenge-detail">
      <div className="challenge-chrome">
        <ActionLink href={backHref} tone="quiet" className="challenge-back">
          <ArrowLeft size={17} aria-hidden="true" />
          Back to History
        </ActionLink>
      </div>

      <ReportProblem error={query.error ?? problem} />
      {query.isPending ? <LoadingState label="Loading challenge details…" /> : null}
      {recorded && (
        <p role="status" className="challenge-detail__pause">
          Your completion declaration was recorded {localTime(recorded.declaredAt)}.
        </p>
      )}

      {value ? (
        <article className="cd" data-tone={tone}>
          <header className="cd-hero">
            <div className="cd-hero__main">
              <div className="cd-hero__tags">
                <span className="cd-status">{toneLabel[tone]}</span>
                <span className="cd-platform">
                  <ProviderMark provider={value.stream.provider} size={14} />
                  {providerName[value.stream.provider]}
                </span>
              </div>
              <h1 ref={heading} tabIndex={-1} className="cd-title">
                {value.contentAvailability === 'available'
                  ? value.terms.text
                  : 'Challenge content unavailable'}
              </h1>
              <p className="cd-meta">
                {authors ? <>Suggested by {authors} · </> : null}
                Picked {localTime(value.acceptedAt)}
              </p>
              <ChallengeQuickActions challenge={value} actions={actions} />
            </div>
            <div className="cd-hero__goal">
              <GoalRing percent={percent} tone={tone} />
              <dl className="cd-goal">
                <div>
                  <dt>Raised</dt>
                  <dd>{moneyDisplay(value.funding.eligibleGross, currency)}</dd>
                </div>
                <div>
                  <dt>Goal</dt>
                  <dd>{moneyDisplay(value.terms.goal.amountMinor, currency)}</dd>
                </div>
                {reachedIn ? (
                  <div>
                    <dt>Reached in</dt>
                    <dd>{reachedIn}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </header>

          {actions.includes('declare') && canDeclare(value) && !recorded && streamEnded ? (
            <div className="cd-cta cd-cta--ended" role="note">
              <RadioTower size={22} aria-hidden="true" />
              <p>
                <strong>This stream has ended.</strong> A challenge can only be marked as completed
                live, on the stream it was picked on.
              </p>
            </div>
          ) : null}
          {actions.includes('declare') && canDeclare(value) && !recorded && !streamEnded ? (
            <div className="cd-cta">
              <PartyPopper size={22} aria-hidden="true" />
              <p>
                <strong>Your viewers funded this.</strong> Do it on stream, then mark it as
                completed.
              </p>
              <Button
                ref={trigger}
                disabled={query.isFetching}
                onClick={() => {
                  try {
                    setProblem(null);
                    setSelected({ challenge: value, attempt: client.prepare(value) });
                  } catch (error) {
                    setProblem(error);
                  }
                }}
              >
                Declare completion
              </Button>
            </div>
          ) : null}

          {value.funding.state === 'pending' &&
            value.contentAvailability === 'available' &&
            Date.parse(value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt) >
              Date.parse(query.data!.serverTime) &&
            BigInt(value.funding.unclassifiedGross) > 0n &&
            BigInt(value.funding.eligibleGross) + BigInt(value.funding.unclassifiedGross) >=
              BigInt(value.terms.goal.amountMinor) && (
              <p role="status" className="challenge-detail__pause">
                Contributions are paused while Darve verifies payments that could already reach the
                goal.
              </p>
            )}
          {(value.funding.financialReviewRequired || value.funding.adjustmentInconsistent) && (
            <p role="status" className="challenge-detail__pause">
              Financial information needs review.
            </p>
          )}

          <section className="cd-panel" aria-labelledby="cd-journey-title">
            <h2 id="cd-journey-title">Timeline</h2>
            <Journey
              challenge={value}
              serverTime={query.data!.serverTime}
              streamEnded={streamEnded}
            />
          </section>

          <div className="cd-grid">
            <section className="cd-panel" aria-labelledby="cd-window-title">
              <h2 id="cd-window-title">Funding window</h2>
              <FundingWindowBar challenge={value} serverTime={query.data!.serverTime} />
              <dl className="cd-facts">
                <div>
                  <dt>{value.funding.state === 'pending' ? 'Closes' : 'Closed'}</dt>
                  <dd>
                    <FundingCloseTime
                      deadline={
                        value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt
                      }
                      serverTime={query.data!.serverTime}
                      open={value.funding.state === 'pending'}
                    />
                  </dd>
                </div>
                {pendingCheckouts > 0 ? (
                  <div>
                    <dt>Payments in progress</dt>
                    <dd>{pendingCheckouts}</dd>
                  </div>
                ) : null}
              </dl>
            </section>

            <section className="cd-panel" aria-labelledby="cd-money-title">
              <h2 id="cd-money-title">Where the money went</h2>
              <MoneyBreakdown challenge={value} />
              <dl className="cd-facts">
                <div>
                  <dt>Held for this challenge</dt>
                  <dd>{moneyDisplay(value.funding.remainingContributions, currency)}</dd>
                </div>
              </dl>
            </section>

            <section className="cd-panel" aria-labelledby="cd-origin-title">
              <h2 id="cd-origin-title">From your chat</h2>
              <ChatOrigin session={session} scope={snapshot.scope} roundId={value.roundId} />
            </section>
          </div>
        </article>
      ) : null}

      {selected && (
        <DeclarationDialog
          client={client}
          challenge={selected.challenge}
          current={value}
          attempt={selected.attempt}
          available={!!value && !query.isFetching}
          onDismiss={() => {
            returnFocus.current = true;
            setSelected(null);
          }}
          onReconcile={() => query.refetch()}
          onSuccess={onSuccess}
        />
      )}
    </div>
  );
}
