import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { ContentState } from '@/design-system/content-state';
import {
  createCoinReadClient,
  type CoinAccountResponse,
  type CoinMissionsResponse,
} from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { coinAmount, coinTime, coinProblem, missionDetails, ledgerRows } from './model';
import { readCoinBalance, subscribeCoinBalance, writeCoinBalance } from './balance-store';
import './coins.css';

function useCountUp(target: number, durationMs = 900) {
  const [value, setValue] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    if (reduce || !Number.isFinite(target)) {
      frame = requestAnimationFrame(() => {
        current.current = target;
        setValue(target);
      });
      return () => cancelAnimationFrame(frame);
    }
    const start = performance.now();
    const origin = current.current;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(origin + (target - origin) * eased);
      current.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, durationMs]);
  return value;
}

type MissionId = keyof typeof missionDetails;

const firstIds = [
  'collection.first_success',
  'funding.first_goal',
  'completion.first_declaration',
] as const satisfies MissionId[];

const ideaIds = [
  'suggestions.10',
  'suggestions.100',
  'suggestions.1000',
] as const satisfies MissionId[];

const accountStates = {
  synchronized: { label: 'Up to date', tone: 'success' as const },
  synchronization_pending: { label: 'Verification pending', tone: 'warning' as const },
  unconfigured: { label: 'Rewards not configured', tone: 'neutral' as const },
  unavailable: { label: 'Availability unconfirmed', tone: 'warning' as const },
};

function Checked({ time }: { time: string }) {
  return (
    <p className="coins-checked">
      Last checked <time dateTime={time}>{coinTime(time)}</time>
    </p>
  );
}

function Problem({ error }: { error: unknown }) {
  return (
    <p role="alert" className="coins-problem">
      {coinProblem(error)}
    </p>
  );
}

function CoinMark() {
  return <span className="coins-mark" aria-hidden="true" />;
}

function BalanceHero({ value, onCollect }: { value: CoinAccountResponse; onCollect?: () => void }) {
  const shared = useSyncExternalStore(subscribeCoinBalance, readCoinBalance, readCoinBalance);
  const state = accountStates[value.data.state];
  const spendable = shared ?? value.data.spendableBalance;
  const spendableNumber = Number(spendable);
  const counted = useCountUp(Number.isFinite(spendableNumber) ? spendableNumber : 0);
  const available = Number.isFinite(spendableNumber)
    ? counted.toLocaleString('en')
    : coinAmount(spendable);
  const recorded = coinAmount(shared ?? value.data.balance);

  return (
    <section className="coins-hero" aria-labelledby="coins-balance-heading">
      <div className="coins-hero__main">
        <CoinMark />
        <div className="coins-hero__copy">
          <p className="coins-hero__label" id="coins-balance-heading">
            Available to spend
          </p>
          <p className="coins-hero__value" aria-live="polite">
            <span className="coins-hero__amount">{available}</span>
            <span>coins</span>
          </p>
          <p className="coins-hero__meta">
            Recorded {recorded}
            {!value.data.redemptionAllowed ? ' · Redemptions paused' : null}
          </p>
          {onCollect ? (
            <button type="button" className="coins-hero__demo" onClick={onCollect}>
              Collect +40 demo coins
            </button>
          ) : null}
        </div>
      </div>
      <div className="coins-hero__aside">
        <span className={'coins-pill coins-pill--' + state.tone}>{state.label}</span>
        <p>Coins have no cash value and cannot be transferred.</p>
        <Checked time={value.serverTime} />
      </div>
    </section>
  );
}

function MissionReward({
  completed,
  earned,
  currentReward,
}: {
  completed: boolean;
  earned: string | null;
  currentReward: string | null;
}) {
  const amount = completed
    ? coinAmount(earned)
    : currentReward === null
      ? null
      : coinAmount(currentReward);

  return (
    <div className={'coins-reward' + (completed ? ' is-earned' : '')}>
      <span className="coins-reward__prefix">{completed ? '+' : ''}</span>
      <strong>{amount === null ? '—' : amount}</strong>
      <span className="coins-reward__unit">coins</span>
    </div>
  );
}

function FirstMissions({ value }: { value: CoinMissionsResponse }) {
  return (
    <ul className="coins-track">
      {firstIds.map((id) => {
        const mission = value.data.missions.find((item) => item.id === id)!;
        const detail = missionDetails[id];
        const done = mission.completed;
        return (
          <li key={id} className={'coins-track__item' + (done ? ' is-complete' : ' is-open')}>
            <span className="coins-track__mark" aria-hidden="true">
              {done ? <Check size={15} strokeWidth={2.75} /> : null}
            </span>
            <div className="coins-track__body">
              <div className="coins-track__text">
                <div className="coins-track__title-row">
                  <h3>{detail.title}</h3>
                  <span className={'coins-state' + (done ? ' is-complete' : ' is-open')}>
                    {done ? 'Completed' : 'Available'}
                  </span>
                </div>
                <p>{detail.description}</p>
                {mission.completedAt ? (
                  <time dateTime={mission.completedAt}>{coinTime(mission.completedAt)}</time>
                ) : (
                  <span className="coins-track__wait">Not completed yet</span>
                )}
              </div>
              <MissionReward
                completed={mission.completed}
                earned={mission.earned}
                currentReward={mission.currentReward}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function IdeaMissions({ value }: { value: CoinMissionsResponse }) {
  const progress = value.data.progress;
  const cap = value.data.progressCap;
  const overallPct = cap > 0 ? Math.min(100, (progress / cap) * 100) : 0;

  return (
    <div className="coins-ideas">
      <div className="coins-ideas__head">
        <div>
          <p className="coins-ideas__label">Viewer ideas recorded</p>
          <p className="coins-ideas__count">
            {progress.toLocaleString('en')}
            <span> / {cap.toLocaleString('en')}</span>
          </p>
        </div>
        <div
          className="coins-ideas__bar"
          role="progressbar"
          aria-label="Qualifying suggestions"
          aria-valuemin={0}
          aria-valuemax={cap}
          aria-valuenow={progress}
        >
          <span style={{ width: overallPct + '%' }} />
        </div>
        <p className="coins-ideas__note">
          Same idea from the same viewer in one round counts once.
        </p>
      </div>

      <ul className="coins-milestones">
        {ideaIds.map((id, index) => {
          const mission = value.data.missions.find((item) => item.id === id)!;
          const detail = missionDetails[id];
          const target = detail.target ?? 0;
          const current = Math.min(progress, target);
          const pct = target > 0 ? Math.min(100, (current / target) * 100) : 0;

          const done = mission.completed;
          const previousId = index > 0 ? ideaIds[index - 1] : null;
          const previousDone =
            previousId === null ||
            Boolean(value.data.missions.find((item) => item.id === previousId)?.completed);
          const locked = !done && !previousDone;
          const stateClass = done ? ' is-complete' : locked ? ' is-locked' : ' is-open';
          const stateLabel = done ? 'Completed' : locked ? 'Locked' : 'Available';
          return (
            <li key={id} className={'coins-milestone' + stateClass}>
              <div className="coins-milestone__copy">
                <div className="coins-milestone__title-row">
                  <h3>{detail.title}</h3>
                  <span className={'coins-state' + stateClass}>{stateLabel}</span>
                </div>
                <p>{detail.description}</p>
                <div className="coins-milestone__progress">
                  <div
                    className="coins-milestone__track"
                    role="progressbar"
                    aria-label={detail.title + ' progress'}
                    aria-valuemin={0}
                    aria-valuemax={target}
                    aria-valuenow={current}
                  >
                    <span style={{ width: pct + '%' }} />
                  </div>
                  <span>
                    {current.toLocaleString('en')} / {target.toLocaleString('en')}
                  </span>
                </div>
              </div>
              <MissionReward
                completed={mission.completed}
                earned={mission.earned}
                currentReward={mission.currentReward}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Missions({ value }: { value: CoinMissionsResponse }) {
  return (
    <div className="coins-missions">
      <section className="coins-block" aria-labelledby="coins-firsts-heading">
        <header className="coins-block__head">
          <h2 id="coins-firsts-heading">Firsts</h2>
          <p>One-time rewards for your first stream milestones.</p>
        </header>
        <FirstMissions value={value} />
      </section>

      <section className="coins-block" aria-labelledby="coins-ideas-heading">
        <header className="coins-block__head">
          <h2 id="coins-ideas-heading">Idea milestones</h2>
          <p>Keep collecting qualifying viewer suggestions.</p>
        </header>
        <IdeaMissions value={value} />
      </section>

      <Checked time={value.serverTime} />
    </div>
  );
}

const activityNames = {
  mission: 'Mission reward',
  adjustment: 'Staff adjustment',
  redemption: 'Template redemption',
};

export function Coins({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const client = useMemo(() => createCoinReadClient(session), [session]);
  const shared = useSyncExternalStore(subscribeCoinBalance, readCoinBalance, readCoinBalance);
  const account = useQuery({
    queryKey: snapshot.scope.key(['coins', 'account']),
    queryFn: ({ signal }) => client.account(signal),
    retry: false,
  });
  const missions = useQuery({
    queryKey: snapshot.scope.key(['coins', 'missions']),
    queryFn: ({ signal }) => client.missions(signal),
    retry: false,
  });
  const historyKey = snapshot.scope.key(['coins', 'ledger']);
  const history = useInfiniteQuery({
    queryKey: historyKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      client.ledger(pageParam ? { cursor: pageParam } : {}, signal),
    getNextPageParam: (page) => page.data.nextCursor,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const rows = ledgerRows(history.data?.pages ?? []);
  const remote = account.data?.data.spendableBalance;

  useEffect(() => {
    if (remote && !shared) writeCoinBalance(remote);
  }, [remote, shared]);

  return (
    <div className="coins-page">
      <div className="coins-chrome">
        <ActionLink href="/shop" tone="quiet" className="coins-back">
          <ArrowLeft size={17} aria-hidden="true" />
          Back to Shop
        </ActionLink>
      </div>

      {account.isPending ? (
        <div className="coins-hero coins-hero--loading">
          <LoadingState label="Loading coin balance…" />
        </div>
      ) : account.isError ? (
        <div className="coins-hero">
          <Problem error={account.error} />
        </div>
      ) : (
        <BalanceHero
          value={account.data}
          onCollect={() => {
            const base = shared ?? account.data.data.spendableBalance ?? '0';
            writeCoinBalance((BigInt(base) + 40n).toString());
          }}
        />
      )}

      <div className="coins-missions-shell">
        {missions.isPending ? (
          <LoadingState label="Loading coin missions…" />
        ) : missions.isError ? (
          <Problem error={missions.error} />
        ) : (
          <Missions value={missions.data} />
        )}
      </div>

      <section className="coins-history" aria-labelledby="coins-history-heading">
        <header className="coins-block__head">
          <h2 id="coins-history-heading">History</h2>
          <p>Most recent first.</p>
        </header>

        {history.isPending ? (
          <LoadingState label="Loading coin history…" />
        ) : rows === null ? (
          <Problem error={null} />
        ) : history.isError ? (
          <Problem error={history.error} />
        ) : rows.length === 0 ? (
          <ContentState kind="empty" title="No coin activity yet">
            <p>Mission rewards and adjustments will show here once recorded.</p>
          </ContentState>
        ) : (
          <ol className="coins-ledger">
            {rows.map((row) => {
              const positive = !row.delta.startsWith('-');
              return (
                <li key={row.id} className="coins-ledger__row">
                  <div className="coins-ledger__when">
                    <time dateTime={row.createdAt}>{coinTime(row.createdAt)}</time>
                    <span>{activityNames[row.kind]}</span>
                  </div>
                  <div className="coins-ledger__amounts">
                    <strong className={positive ? 'is-plus' : 'is-minus'}>
                      {coinAmount(row.delta, true)}
                    </strong>
                    <span>{coinAmount(row.balance)} after</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {history.hasNextPage && rows !== null && !history.isError ? (
          <div className="coins-history__actions">
            <Button
              tone="secondary"
              disabled={history.isFetching || history.isError}
              onClick={() => {
                void history.fetchNextPage();
              }}
            >
              {history.isFetchingNextPage ? 'Loading more…' : 'Load more'}
            </Button>
          </div>
        ) : null}
        {history.data?.pages[0] ? <Checked time={history.data.pages[0].serverTime} /> : null}
      </section>
    </div>
  );
}
