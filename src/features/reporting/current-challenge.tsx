import { useEffect, useRef, useState } from 'react';
import { Clock3, Lock, UserRound } from 'lucide-react';
import {
  canDeclare,
  moneyText,
  type ChallengeDto,
  type DeclarationAttempt,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { pulseHaptic } from '@/shared/device-presence';
import { DeclarationDialog } from './declaration-dialog';
import { ReportProblem } from './common';
import { useCurrentChallenge } from './use-current-challenge';
import './reporting.css';

function cardMoney(amountMinor: string | null, currency: string) {
  const raw = moneyText(amountMinor, currency);
  if (amountMinor === null) return raw;
  if (currency === 'EUR') return '€' + raw.replace(/ EUR$/, '');
  if (currency === 'USD') return '$' + raw.replace(/ USD$/, '');
  return raw;
}

function FundingClock({ deadline, serverTime }: { deadline: string; serverTime: string }) {
  const remaining = Date.parse(deadline) - Date.parse(serverTime);
  const [sample] = useState(() => performance.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setInterval(() => {
      const next = performance.now() - sample;
      setElapsed(next);
      if (next >= remaining) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [remaining, sample]);

  const left = Math.max(0, remaining - elapsed);
  const totalSeconds = Math.floor(left / 1000);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  const urgent = totalSeconds > 0 && totalSeconds <= 60;

  return (
    <time
      dateTime={deadline}
      className={urgent ? 'current-challenge__clock is-urgent' : 'current-challenge__clock'}
    >
      {minutes}:{seconds}
    </time>
  );
}

export function CurrentChallenge({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const { client, query, challenge, serverTime } = useCurrentChallenge(session, snapshot.scope);
  const [selected, setSelected] = useState<{
    challenge: ChallengeDto;
    attempt: DeclarationAttempt;
  } | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [declared, setDeclared] = useState(false);
  const action = useRef<HTMLButtonElement>(null);
  const goalPulse = useRef(false);
  const ready = challenge ? canDeclare(challenge) : false;

  useEffect(() => {
    if (!ready) {
      goalPulse.current = false;
      return;
    }
    if (goalPulse.current) return;
    goalPulse.current = true;
    pulseHaptic([18, 40, 18]);
  }, [ready]);

  if (query.isPending) {
    return (
      <section className="current-challenge is-loading" aria-busy="true">
        <p role="status">Loading current challenge…</p>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section className="current-challenge">
        <ReportProblem error={query.error} />
      </section>
    );
  }

  if (!challenge) {
    if (!declared) return null;
    return (
      <section className="current-challenge current-challenge--complete" role="status">
        <div className="current-challenge__main">
          <p className="current-challenge__eyebrow">Challenge complete</p>
          <h2 id="current-challenge-title">Ready for the next round</h2>
          <p className="current-challenge__next">
            Declaration recorded. Start the next collection when you are ready.
          </p>
        </div>
        <div className="current-challenge__actions">
          <a className="current-challenge__complete" href="#dash-collection-title">
            Start next collection
          </a>
        </div>
      </section>
    );
  }

  const goal = BigInt(challenge.terms.goal.amountMinor);
  const raised = BigInt(challenge.funding.eligibleGross);
  const progress =
    goal > 0n ? Math.min(100, Number((raised * 10000n) / goal) / 100) : ready ? 100 : 0;
  const author =
    challenge.authors.find((row) => row.displayName)?.displayName ?? 'Viewer challenge';
  const deadline = challenge.fundingWindow?.effectiveClosesAt ?? challenge.terms.fundingClosesAt;
  const currency = challenge.terms.goal.currency;
  // TODO(design): needs backend — top/latest donor names are not on ChallengeDto yet.

  const onSuccess = () => {
    setDeclared(true);
    pulseHaptic([12, 30, 12, 30, 24]);
    setSelected(null);
    void snapshot.scope.queryClient.invalidateQueries({
      queryKey: snapshot.scope.key(['challenge-history']),
    });
    void snapshot.scope.queryClient.invalidateQueries({
      queryKey: snapshot.scope.key(['challenge', challenge.id]),
    });
  };

  return (
    <>
      <section
        className={
          'current-challenge' +
          (ready ? ' current-challenge--funded' : ' current-challenge--pending')
        }
        aria-labelledby="current-challenge-title"
      >
        <div className="current-challenge__main">
          <p className="current-challenge__eyebrow">Current challenge</p>
          <h2 id="current-challenge-title">
            {challenge.terms.text ?? 'Challenge content unavailable'}
          </h2>
          <div className="current-challenge__meta">
            <span className="current-challenge__chip">
              <UserRound size={14} aria-hidden="true" />
              {author}
            </span>
            <span className="current-challenge__chip">
              <Clock3 size={14} aria-hidden="true" />
              <FundingClock deadline={deadline} serverTime={serverTime} />
            </span>
          </div>
        </div>

        <div className="current-challenge__side">
          <span className="current-challenge__live">Live on stream</span>
          <div className="current-challenge__funding">
            <div>
              <p className="current-challenge__raised-label">Raised so far</p>
              <p className="current-challenge__raised">
                {cardMoney(challenge.funding.eligibleGross, currency)}
              </p>
            </div>
            <p className="current-challenge__goal">
              Goal {cardMoney(challenge.terms.goal.amountMinor, currency)}
            </p>
          </div>
          <div
            className="current-challenge__bar"
            role="progressbar"
            aria-label="Funding progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress)}
          >
            <span style={{ width: progress + '%' }} />
          </div>
          <div className="current-challenge__actions">
            {ready ? (
              <button
                ref={action}
                type="button"
                className="current-challenge__complete"
                onClick={() => {
                  try {
                    setProblem(null);
                    setSelected({ challenge, attempt: client.prepare(challenge) });
                  } catch (error) {
                    setProblem(error);
                  }
                }}
              >
                <span className="current-challenge__label-desktop">Challenge Completed</span>
                <span className="current-challenge__label-mobile">Declare completion</span>
              </button>
            ) : (
              <button type="button" className="current-challenge__locked" disabled>
                <Lock size={15} aria-hidden="true" />
                <span className="current-challenge__label-desktop">Goal Not Reached</span>
                <span className="current-challenge__label-mobile">Goal not reached</span>
              </button>
            )}
          </div>
          {ready ? (
            <p className="current-challenge__next">
              Goal reached — declare when you finish on stream.
            </p>
          ) : null}
          <ReportProblem error={problem} />
        </div>
      </section>

      {selected ? (
        <DeclarationDialog
          client={client}
          challenge={selected.challenge}
          current={challenge}
          attempt={selected.attempt}
          available={!query.isFetching}
          onDismiss={() => {
            setSelected(null);
            action.current?.focus();
          }}
          onReconcile={() => query.refetch()}
          onSuccess={onSuccess}
        />
      ) : null}
    </>
  );
}
