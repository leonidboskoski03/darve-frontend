import { useMemo, useRef, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { LoadingState } from '@/design-system/loading-state';
import { moneyDisplay } from '@/design-system/money-display';
import { createReportingClient, reportTime } from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import { FundingCloseTime } from './funding-close-time';
import { PublicChallengeActions } from './public-challenge-actions';
import './reporting.css';

function statusTone(funding: string, performance: string) {
  if (performance === 'declared_complete') return 'complete';
  if (funding === 'funded') return 'funded';
  return 'pending';
}

function authorLine(authors: { displayName: string | null; provider: string }[]): string | null {
  if (authors.length === 0) return null;
  return authors.map((author) => author.displayName ?? 'Unnamed viewer').join(' · ');
}

/** How long from accept until the goal was reached — streamer-facing. */
function timeToGoal(acceptedAt: string, goalReachedAt: string): string | null {
  const start = Date.parse(acceptedAt);
  const end = Date.parse(goalReachedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  const totalSec = Math.round((end - start) / 1000);
  if (totalSec < 60) return totalSec <= 1 ? 'Under a minute' : `${totalSec} seconds`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins < 60) {
    if (secs === 0) return mins === 1 ? '1 minute' : `${mins} minutes`;
    return `${mins} min ${secs} sec`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (remMins === 0) return hours === 1 ? '1 hour' : `${hours} hours`;
  return `${hours} h ${remMins} min`;
}

export function ChallengeDetail({
  session,
  snapshot,
  id,
  backHref = '/challenges',
  backLabel = 'Back to History',
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  id: string;
  backHref?: string;
  backLabel?: string;
  /** Kept for route composition; ideas stay off this page. */
  ideas?: (roundId: string) => ReactNode;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const key = snapshot.scope.key(['challenge', id]);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => client.challenge(id, signal),
    retry: false,
    refetchInterval: ({ state }) =>
      state.data?.data.funding.state === 'pending' && !state.error && state.dataUpdateCount <= 24
        ? 5_000
        : false,
  });
  const value = !query.isError ? query.data?.data : undefined;
  const tone = value ? statusTone(value.funding.state, value.performance.state) : 'pending';
  const authors = value ? authorLine(value.authors) : null;
  const refunded = value ? BigInt(value.funding.refundedGross) : 0n;
  const pendingCheckouts = value?.funding.pendingCheckoutCount ?? 0;
  const goalReachedAt = value?.funding.goalReachedAt ?? null;
  const reachedIn = value && goalReachedAt ? timeToGoal(value.acceptedAt, goalReachedAt) : null;

  return (
    <div className="challenge-detail">
      <div className="challenge-chrome">
        <ActionLink href={backHref} tone="quiet" className="challenge-back">
          <ArrowLeft size={17} aria-hidden="true" />
          {backLabel}
        </ActionLink>
      </div>

      <ReportProblem error={query.error} />
      {query.isPending ? <LoadingState label="Loading challenge details…" /> : null}

      {value ? (
        <article className={'challenge-detail__card challenge-detail__card--' + tone}>
          <header className="challenge-detail__hero">
            <h1 ref={heading} tabIndex={-1} className="challenge-detail__title">
              {value.contentAvailability === 'available'
                ? value.terms.text
                : 'Challenge content unavailable'}
            </h1>
            {authors ? <p className="challenge-detail__authors">{authors}</p> : null}
          </header>

          <section className="challenge-detail__panel" aria-labelledby="challenge-funding-title">
            <h2 id="challenge-funding-title">Funding</h2>
            {value.funding.state === 'pending' &&
              value.contentAvailability === 'available' &&
              Date.parse(value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt) >
                Date.parse(query.data!.serverTime) &&
              BigInt(value.funding.unclassifiedGross) > 0n &&
              BigInt(value.funding.eligibleGross) + BigInt(value.funding.unclassifiedGross) >=
                BigInt(value.terms.goal.amountMinor) && (
                <p role="status" className="challenge-detail__pause">
                  Contributions are paused while Darve verifies payments that could already reach
                  the goal.
                </p>
              )}
            <PublicChallengeActions challenge={value} />
            <dl className="report-details challenge-detail__facts">
              <div>
                <dt>Goal</dt>
                <dd>{moneyDisplay(value.terms.goal.amountMinor, value.terms.goal.currency)}</dd>
              </div>
              <div>
                <dt>Raised</dt>
                <dd>{moneyDisplay(value.funding.eligibleGross, value.terms.goal.currency)}</dd>
              </div>
              {goalReachedAt ? (
                <div>
                  <dt>Goal reached</dt>
                  <dd>{reportTime(goalReachedAt)}</dd>
                </div>
              ) : null}
              {reachedIn ? (
                <div>
                  <dt>Reached in</dt>
                  <dd>{reachedIn}</dd>
                </div>
              ) : null}
              <div>
                <dt>Accepted</dt>
                <dd>{reportTime(value.acceptedAt)}</dd>
              </div>
              <div>
                <dt>Held for this challenge</dt>
                <dd>
                  {moneyDisplay(value.funding.remainingContributions, value.terms.goal.currency)}
                </dd>
              </div>
              <div>
                <dt>{value.funding.state === 'pending' ? 'Funding closes' : 'Funding closed'}</dt>
                <dd>
                  <FundingCloseTime
                    deadline={value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt}
                    serverTime={query.data!.serverTime}
                    open={value.funding.state === 'pending'}
                  />
                </dd>
              </div>
              {pendingCheckouts > 0 ? (
                <div>
                  <dt>Pending checkouts</dt>
                  <dd>{pendingCheckouts}</dd>
                </div>
              ) : null}
              {refunded > 0n ? (
                <div>
                  <dt>Refunded</dt>
                  <dd>{moneyDisplay(value.funding.refundedGross, value.terms.goal.currency)}</dd>
                </div>
              ) : null}
            </dl>
            {(value.funding.financialReviewRequired || value.funding.adjustmentInconsistent) && (
              <p role="status" className="challenge-detail__pause">
                Financial information needs review.
              </p>
            )}
          </section>
        </article>
      ) : null}
    </div>
  );
}
