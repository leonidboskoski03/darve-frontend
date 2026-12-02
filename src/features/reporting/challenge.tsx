import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import {
  createReportingClient,
  canDeclare,
  moneyText,
  reportTime,
  fundingLabel,
  performanceLabel,
  type ChallengeDto,
  type DeclarationAttempt,
  type Declaration,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { AsOf, ReportProblem } from './common';
import { DeclarationDialog } from './declaration-dialog';
import { FundingCloseTime } from './funding-close-time';
import { PublicChallengeActions } from './public-challenge-actions';
import { RoundAnalytics } from './analytics';
import './reporting.css';

type ChallengeSection = 'challenge' | 'analytics' | 'ideas';

export function ChallengeDetail({
  session,
  snapshot,
  id,
  backHref = '/dashboard?challenges=past',
  backLabel = 'Back to challenges',
  ideas,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  id: string;
  backHref?: string;
  backLabel?: string;
  /** Composed in routes/ from suggestion-review. */
  ideas?: (roundId: string) => ReactNode;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const key = snapshot.scope.key(['challenge', id]);
  const [section, setSection] = useState<ChallengeSection>('challenge');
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
  return (
    <>
      <header className="report-heading">
        <span>Your stream</span>
        <h1 ref={heading} tabIndex={-1}>
          Challenge
        </h1>
        <p>Funding progress, analytics, and source ideas for this accepted challenge.</p>
      </header>
      <div className="report-actions">
        <a href={backHref}>{backLabel}</a>
      </div>
      <ReportProblem error={query.error ?? problem} />
      {query.isPending && <p role="status">Loading challenge details…</p>}
      {recorded && (
        <p role="status">
          Your completion declaration was recorded {reportTime(recorded.declaredAt)}. Verification:
          streamer declaration.
        </p>
      )}
      {value && (
        <>
          <nav className="challenge-tabs" aria-label="Challenge sections">
            {(
              [
                ['challenge', 'Challenge'],
                ['analytics', 'Analytics'],
                ['ideas', 'Ideas'],
              ] as const
            ).map(([keyName, label]) => (
              <button
                key={keyName}
                type="button"
                className={'challenge-tabs__item' + (section === keyName ? ' is-active' : '')}
                aria-current={section === keyName ? 'page' : undefined}
                onClick={() => setSection(keyName)}
              >
                {label}
              </button>
            ))}
          </nav>
          {section === 'analytics' ? (
            <RoundAnalytics
              session={session}
              snapshot={snapshot}
              roundId={value.roundId}
              embedded
            />
          ) : null}
          {section === 'ideas' ? (
            <section className="report-panel challenge-ideas">
              <h2>Source ideas</h2>
              <p className="report-muted">
                Ideas from this challenge’s collection round. Accept is only available from
                Collected while the round is still open for choice.
              </p>
              {ideas?.(value.roundId) ?? null}
            </section>
          ) : null}
          {section === 'challenge' ? (
            <>
              <AsOf time={query.data!.serverTime} />
              <section className="report-panel">
                <span className="report-eyebrow">
                  {value.stream.provider} · {fundingLabel(value.funding.state)}
                </span>
                <h2 className="report-source-text">
                  {value.contentAvailability === 'available'
                    ? value.terms.text
                    : 'Challenge content unavailable'}
                </h2>
                {value.funding.state === 'funded' && <p role="status">Goal reached ✓</p>}
                {value.funding.state === 'pending' &&
                  value.contentAvailability === 'available' &&
                  Date.parse(
                    value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt,
                  ) > Date.parse(query.data!.serverTime) &&
                  BigInt(value.funding.unclassifiedGross) > 0n &&
                  BigInt(value.funding.eligibleGross) + BigInt(value.funding.unclassifiedGross) >=
                    BigInt(value.terms.goal.amountMinor) && (
                    <p role="status">
                      Contributions are paused while Darve verifies the timing of payments that
                      could already reach the goal.
                    </p>
                  )}
                <p>{performanceLabel(value.performance.state)}</p>
                <PublicChallengeActions challenge={value} />
                <dl className="report-details">
                  <div>
                    <dt>Accepted goal</dt>
                    <dd>{moneyText(value.terms.goal.amountMinor, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Funding duration</dt>
                    <dd>{value.terms.fundingDurationSeconds} seconds</dd>
                  </div>
                  <div>
                    <dt>Accepted</dt>
                    <dd>{reportTime(value.acceptedAt)}</dd>
                  </div>
                  <div>
                    <dt>Funding closes</dt>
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
                  <div>
                    <dt>Verified gross contributions</dt>
                    <dd>{moneyText(value.funding.confirmedGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Eligible gross</dt>
                    <dd>{moneyText(value.funding.eligibleGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Late gross</dt>
                    <dd>{moneyText(value.funding.lateGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Timing unclassified</dt>
                    <dd>{moneyText(value.funding.unclassifiedGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Refunded gross</dt>
                    <dd>{moneyText(value.funding.refundedGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Reversed gross</dt>
                    <dd>{moneyText(value.funding.reversedGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Adjusted gross</dt>
                    <dd>{moneyText(value.funding.adjustedGross, value.terms.goal.currency)}</dd>
                  </div>
                  <div>
                    <dt>Held for this challenge</dt>
                    <dd>
                      {moneyText(value.funding.remainingContributions, value.terms.goal.currency)}
                    </dd>
                  </div>
                  <div>
                    <dt>Pending checkouts</dt>
                    <dd>{value.funding.pendingCheckoutCount}</dd>
                  </div>
                  <div>
                    <dt>Reconciliation</dt>
                    <dd>
                      {value.funding.reconciliationStatus === 'clear'
                        ? 'Clear'
                        : value.funding.reconciliationStatus === 'checking'
                          ? 'Checking'
                          : 'Needs review'}
                    </dd>
                  </div>
                </dl>
                {(value.funding.financialReviewRequired ||
                  value.funding.adjustmentInconsistent) && (
                  <p role="status">
                    Financial information needs review. Historical goal recognition is separate from
                    later adjustments.
                  </p>
                )}
                {value.fundingWindow && (
                  <details>
                    <summary>Funding window policy</summary>
                    <p>{value.fundingWindow.disclosure}</p>
                    <p>
                      Original close: {value.fundingWindow.originalClosesAt}. Additional time:{' '}
                      {value.fundingWindow.cumulativeSeconds} seconds.
                    </p>
                  </details>
                )}
                {value.performanceAuthority && (
                  <p className="report-muted">
                    {value.performanceAuthority.revision > 0
                      ? 'Authorized continuation stream'
                      : 'Original stream'}
                    : {value.performanceAuthority.broadcastId}
                  </p>
                )}
                <details>
                  <summary>All {value.authors.length} projected author credits</summary>
                  <ul>
                    {value.authors.map((author, index) => (
                      <li key={index}>
                        {author.displayName ?? 'Unnamed viewer'} · {author.provider}
                      </li>
                    ))}
                  </ul>
                </details>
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
                ) : (
                  <p className="report-muted">
                    {recorded
                      ? 'Your declaration is recorded. Refresh to reconcile the latest challenge status.'
                      : value.performance.state === 'declared_complete'
                        ? 'Completion is already recorded as a streamer declaration.'
                        : value.contentAvailability !== 'available'
                          ? 'The source is unavailable; declaration cannot be prepared.'
                          : 'Completion declaration requires a server-recognized funded challenge awaiting performance.'}
                  </p>
                )}
                {value.performance.declaredAt && (
                  <p>Declared {reportTime(value.performance.declaredAt)} · Streamer declaration.</p>
                )}
              </section>
            </>
          ) : null}
        </>
      )}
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
    </>
  );
}
