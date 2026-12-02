import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, CircleDollarSign, Clock3 } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { LoadingState } from '@/design-system/loading-state';
import {
  createReportingClient,
  moneyText,
  reportTime,
  fundingLabel,
  performanceLabel,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { AsOf, ReportProblem } from './common';
import { FundingCloseTime } from './funding-close-time';
import { PublicChallengeActions } from './public-challenge-actions';
import './reporting.css';

type ChallengeSection = 'challenge' | 'ideas';

function statusTone(funding: string, performance: string) {
  if (performance === 'declared_complete') return 'complete';
  if (funding === 'funded') return 'funded';
  return 'pending';
}

export function ChallengeDetail({
  session,
  snapshot,
  id,
  backHref = '/challenges',
  backLabel = 'Back to History',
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

  return (
    <div className="challenge-detail">
      <div className="challenge-chrome">
        <ActionLink href={backHref} tone="quiet" className="challenge-back">
          <ArrowLeft size={17} aria-hidden="true" />
          {backLabel}
        </ActionLink>
      </div>

      <header className="challenge-detail__pagehead">
        <h1 ref={heading} tabIndex={-1}>
          Challenge details
        </h1>
        <p>Funding and performance stay separate. The accepted terms stay in view.</p>
      </header>

      <ReportProblem error={query.error} />
      {query.isPending ? <LoadingState label="Loading challenge details…" /> : null}

      {value ? (
        <>
          <header className={'challenge-detail__hero challenge-detail__hero--' + tone}>
            <div className="challenge-detail__badges">
              <span className="challenge-detail__badge">{value.stream.provider}</span>
              <span className={'challenge-detail__badge challenge-detail__badge--' + tone}>
                {fundingLabel(value.funding.state)}
              </span>
              <span className="challenge-detail__badge challenge-detail__badge--soft">
                {performanceLabel(value.performance.state)}
              </span>
            </div>
            <h2 className="report-source-text challenge-detail__title">
              {value.contentAvailability === 'available'
                ? value.terms.text
                : 'Challenge content unavailable'}
            </h2>
            <p className="challenge-detail__meta">
              Accepted {reportTime(value.acceptedAt)} · Goal{' '}
              {moneyText(value.terms.goal.amountMinor, value.terms.goal.currency)}
            </p>
            {tone === 'complete' ? (
              <p className="challenge-detail__status" role="status">
                <CheckCircle2 size={18} aria-hidden="true" />
                Completion declared
                {value.performance.declaredAt ? ` ${reportTime(value.performance.declaredAt)}` : ''}
              </p>
            ) : tone === 'funded' ? (
              <p
                className="challenge-detail__status challenge-detail__status--funded"
                role="status"
              >
                <CircleDollarSign size={18} aria-hidden="true" />
                Goal reached. Declare completion from Current challenge on your Dashboard when you
                finish on stream.
              </p>
            ) : (
              <p
                className="challenge-detail__status challenge-detail__status--pending"
                role="status"
              >
                <Clock3 size={18} aria-hidden="true" />
                Funding still open toward{' '}
                {moneyText(value.terms.goal.amountMinor, value.terms.goal.currency)}.
              </p>
            )}
          </header>

          <nav className="challenge-tabs" aria-label="Challenge sections">
            {(
              [
                ['challenge', 'Summary'],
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

          {section === 'ideas' ? (
            <section className="report-panel challenge-ideas">
              <h2>Source ideas</h2>
              <p className="report-muted">
                Ideas from this challenge’s collection round. Accept is only available from
                Collected while the round is still open for choice.
              </p>
              {ideas?.(value.roundId) ?? null}
            </section>
          ) : (
            <>
              <AsOf time={query.data!.serverTime} />
              <section className="report-panel challenge-detail__panel">
                <h2>Funding timeline</h2>
                {value.funding.state === 'pending' &&
                  value.contentAvailability === 'available' &&
                  Date.parse(
                    value.fundingWindow?.effectiveClosesAt ?? value.terms.fundingClosesAt,
                  ) > Date.parse(query.data!.serverTime) &&
                  BigInt(value.funding.unclassifiedGross) > 0n &&
                  BigInt(value.funding.eligibleGross) + BigInt(value.funding.unclassifiedGross) >=
                    BigInt(value.terms.goal.amountMinor) && (
                    <p role="status" className="challenge-detail__pause">
                      Contributions are paused while Darve verifies the timing of payments that
                      could already reach the goal.
                    </p>
                  )}
                <PublicChallengeActions challenge={value} />
                <dl className="report-details challenge-detail__facts">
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
                  <p role="status" className="challenge-detail__pause">
                    Financial information needs review. Historical goal recognition is separate from
                    later adjustments.
                  </p>
                )}
                {value.fundingWindow ? (
                  <details className="challenge-detail__more">
                    <summary>Funding window policy</summary>
                    <p>{value.fundingWindow.disclosure}</p>
                    <p>
                      Original close: {value.fundingWindow.originalClosesAt}. Additional time:{' '}
                      {value.fundingWindow.cumulativeSeconds} seconds.
                    </p>
                  </details>
                ) : null}
                {value.performanceAuthority ? (
                  <p className="report-muted">
                    {value.performanceAuthority.revision > 0
                      ? 'Authorized continuation stream'
                      : 'Original stream'}
                    : {value.performanceAuthority.broadcastId}
                  </p>
                ) : null}
                <details className="challenge-detail__more">
                  <summary>All {value.authors.length} projected author credits</summary>
                  <ul>
                    {value.authors.map((author, index) => (
                      <li key={index}>
                        {author.displayName ?? 'Unnamed viewer'} · {author.provider}
                      </li>
                    ))}
                  </ul>
                </details>
              </section>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
