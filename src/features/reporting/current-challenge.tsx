import { useEffect, useMemo, useRef, useState } from 'react';
import { Clock3, Lock, UserRound } from 'lucide-react';
import {
  canDeclare,
  createReportingClient,
  moneyText,
  type ChallengeDto,
  type DeclarationAttempt,
} from '@/services/reporting/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useChallengePages } from './challenge-pages';
import { DeclarationDialog } from './declaration-dialog';
import { ReportProblem } from './common';
import './reporting.css';

function cardMoney(amountMinor: string | null, currency: string) {
  const raw = moneyText(amountMinor, currency);
  if (amountMinor === null) return raw;
  if (currency === 'EUR') return '€' + raw.replace(/ EUR$/, '');
  if (currency === 'USD') return '$' + raw.replace(/ USD$/, '');
  return raw;
}

function pickCurrent(items: ChallengeDto[]) {
  return (
    items.find((item) => canDeclare(item)) ??
    items.find(
      (item) =>
        item.performance.state !== 'declared_complete' &&
        (item.funding.state === 'pending' || item.funding.state === 'funded'),
    ) ??
    null
  );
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

  return (
    <time dateTime={deadline}>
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
  const client = useMemo(() => createReportingClient(session), [session]);
  const query = useChallengePages(client, snapshot.scope, true);
  const items = [
    ...new Map(
      (query.data?.pages ?? []).flatMap((page) => page.data.items).map((item) => [item.id, item]),
    ).values(),
  ];
  const challenge = pickCurrent(items);
  const serverTime = query.data?.pages[0]?.serverTime ?? new Date().toISOString();
  const [selected, setSelected] = useState<{
    challenge: ChallengeDto;
    attempt: DeclarationAttempt;
  } | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const action = useRef<HTMLButtonElement>(null);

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

  if (!challenge) return null;

  const ready = canDeclare(challenge);
  const goal = BigInt(challenge.terms.goal.amountMinor);
  const raised = BigInt(challenge.funding.eligibleGross);
  const progress =
    goal > 0n ? Math.min(100, Number((raised * 10000n) / goal) / 100) : ready ? 100 : 0;
  const author =
    challenge.authors.find((row) => row.displayName)?.displayName ?? 'Viewer challenge';
  const deadline = challenge.fundingWindow?.effectiveClosesAt ?? challenge.terms.fundingClosesAt;
  const currency = challenge.terms.goal.currency;

  const onSuccess = () => {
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
      <section className="current-challenge" aria-labelledby="current-challenge-title">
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
                Challenge Completed
              </button>
            ) : (
              <button type="button" className="current-challenge__locked" disabled>
                <Lock size={15} aria-hidden="true" />
                Goal Not Reached
              </button>
            )}
          </div>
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
