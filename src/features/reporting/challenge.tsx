import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { moneyDisplay } from '@/design-system/money-display';
import { NavigationLink } from '@/design-system/navigation-link';
import {
  createReportingClient,
  canDeclare,
  reportTime,
  type ChallengeDto,
  type DeclarationAttempt,
  type Declaration,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import { DeclarationDialog } from './declaration-dialog';
import { FundingCloseTime } from './funding-close-time';
import { timeToGoal } from './history-model';
import { PublicChallengeActions } from './public-challenge-actions';
import './reporting.css';
import './history.css';

function statusTone(funding: string, performance: string) {
  if (performance === 'declared_complete') return 'complete';
  if (funding === 'funded') return 'funded';
  return 'pending';
}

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
  const tone = value ? statusTone(value.funding.state, value.performance.state) : 'pending';
  const authors = value ? authorLine(value.authors) : null;
  const refunded = value ? BigInt(value.funding.refundedGross) : 0n;
  const pendingCheckouts = value?.funding.pendingCheckoutCount ?? 0;
  const goalReachedAt = value?.funding.goalReachedAt ?? null;
  const reachedIn = value && goalReachedAt ? timeToGoal(value.acceptedAt, goalReachedAt) : null;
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
          Your completion declaration was recorded {reportTime(recorded.declaredAt)}.
        </p>
      )}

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
                <dd>{moneyDisplay(value.terms.goal.amountMinor, currency)}</dd>
              </div>
              <div>
                <dt>Raised</dt>
                <dd>{moneyDisplay(value.funding.eligibleGross, currency)}</dd>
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
                <dd>{moneyDisplay(value.funding.remainingContributions, currency)}</dd>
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
                  <dd>{moneyDisplay(value.funding.refundedGross, currency)}</dd>
                </div>
              ) : null}
              {value.performance.declaredAt ? (
                <div>
                  <dt>Declared complete</dt>
                  <dd>{reportTime(value.performance.declaredAt)}</dd>
                </div>
              ) : null}
            </dl>
            {(value.funding.financialReviewRequired || value.funding.adjustmentInconsistent) && (
              <p role="status" className="challenge-detail__pause">
                Financial information needs review.
              </p>
            )}
          </section>

          <footer className="challenge-detail__panel challenge-detail__actions">
            {canDeclare(value) && !recorded ? (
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
            ) : null}
            <NavigationLink to={'/support?context=challenge&resource=' + id}>
              Get help with this challenge
            </NavigationLink>
          </footer>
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
