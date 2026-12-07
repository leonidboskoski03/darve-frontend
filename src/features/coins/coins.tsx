import { useMemo } from 'react';
import { useQuery, useInfiniteQuery, useIsFetching } from '@tanstack/react-query';
import { ArrowLeft, Check } from 'lucide-react';
import { Button } from '@/design-system/button';
import { LoadingState } from '@/design-system/loading-state';
import { ContentState } from '@/design-system/content-state';
import { NavigationLink } from '@/design-system/navigation-link';
import {
  createCoinReadClient,
  type CoinAccountResponse,
  type CoinMissionsResponse,
} from '@/services/coins/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import {
  coinAmount,
  coinTime,
  coinProblem,
  missionDetails,
  ledgerRows,
  ledgerLabel,
} from './model';
import './coins.css';

const accountStates = {
  synchronized: {
    label: 'Up to date',
    tone: 'success',
    description: 'Your recorded balance and available balance are shown separately.',
  },
  synchronization_pending: {
    label: 'Verification pending',
    tone: 'warning',
    description:
      'Some activity is still being verified. Available coins update after verification.',
  },
  unconfigured: {
    label: 'Rewards not configured',
    tone: 'neutral',
    description: 'Mission rewards have not been configured for this program.',
  },
  unavailable: {
    label: 'Availability unconfirmed',
    tone: 'warning',
    description: 'Coin availability cannot be confirmed right now.',
  },
} as const;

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

function Balance({ value }: { value: CoinAccountResponse }) {
  const state = accountStates[value.data.state];
  return (
    <>
      <dl className="coins-hero__balances">
        <div className="coins-hero__available">
          <dt>Available to spend</dt>
          <dd className="coins-hero__value">
            <span className="coins-hero__amount">{coinAmount(value.data.spendableBalance)}</span>
            {value.data.spendableBalance !== null && <span> coins</span>}
          </dd>
        </div>
        <div className="coins-hero__recorded">
          <dt>Recorded balance</dt>
          <dd>{coinAmount(value.data.balance)} coins</dd>
        </div>
      </dl>
      {!value.data.redemptionAllowed && (
        <p className="coins-hero__meta">
          New template redemptions are currently unavailable for this account.
        </p>
      )}
      <div className="coins-hero__state">
        <span className={'coins-pill coins-pill--' + state.tone}>{state.label}</span>
        {value.data.state !== 'synchronized' && <p>{state.description}</p>}
      </div>
    </>
  );
}

function Reward({ completed, amount }: { completed: boolean; amount: string | null }) {
  return (
    <p className={'coins-reward' + (completed ? ' is-earned' : '')}>
      {amount === null ? (
        <span className="coins-reward__unit">Not set</span>
      ) : (
        <>
          <strong>{(completed ? '+' : '') + coinAmount(amount)}</strong>{' '}
          <span className="coins-reward__unit">coins</span>
        </>
      )}
    </p>
  );
}

function Missions({ value }: { value: CoinMissionsResponse }) {
  const mission = (id: MissionId) => value.data.missions.find((item) => item.id === id)!;
  const progress = value.data.progress;
  // Reached suggestion milestones join the list; only the next one shows progress.
  const rows = [...firstIds, ...ideaIds.filter((id) => mission(id).completed)];
  const nextIdea = ideaIds.find((id) => !mission(id).completed) ?? null;
  return (
    <>
      <ul className="coins-track coins-track--compact" aria-label="Milestones">
        {rows.map((id) => {
          const row = mission(id);
          return (
            <li key={id} className={'coins-track__item' + (row.completed ? ' is-complete' : '')}>
              <span
                className="coins-track__mark"
                role="img"
                aria-label={row.completed ? 'Completed' : 'Not completed'}
              >
                {row.completed ? <Check size={14} strokeWidth={2.75} aria-hidden="true" /> : null}
              </span>
              <h3>{missionDetails[id].title}</h3>
              <Reward
                completed={row.completed}
                amount={row.completed ? row.earned : row.currentReward}
              />
            </li>
          );
        })}
      </ul>
      {nextIdea ? (
        <NextMilestone
          title={missionDetails[nextIdea].title}
          target={missionDetails[nextIdea].target!}
          progress={progress}
          reward={mission(nextIdea).currentReward}
        />
      ) : (
        <p className="coins-ideas__done">Every suggestion milestone is reached.</p>
      )}
      <p className="coins-ideas__note">
        Repeated messages for the same idea from the same viewer in one round count once.
      </p>
      <Checked time={value.serverTime} />
    </>
  );
}

function NextMilestone({
  title,
  target,
  progress,
  reward,
}: {
  title: string;
  target: number;
  progress: number;
  reward: string | null;
}) {
  const done = Math.min(progress, target);
  return (
    <div className="coins-next">
      <div className="coins-next__row">
        <p>
          <strong>Next: {title}</strong>
          <span>
            {' · '}
            {done.toLocaleString('en')} / {target.toLocaleString('en')}
          </span>
        </p>
        <Reward completed={false} amount={reward} />
      </div>
      <div
        className="coins-milestone__track"
        role="progressbar"
        aria-label={title + ' progress'}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={done}
      >
        <span style={{ width: (done / target) * 100 + '%' }} />
      </div>
    </div>
  );
}

export function Coins({
  session,
  snapshot,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
}) {
  const client = useMemo(() => createCoinReadClient(session), [session]);
  const prefix = snapshot.scope.key(['coins']);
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
  const fetching = useIsFetching({ queryKey: prefix }) > 0;
  const rows = ledgerRows(history.data?.pages ?? []);
  const reloadHistory = () => {
    void snapshot.scope.queryClient.resetQueries({ queryKey: historyKey, exact: true });
  };
  return (
    <div className="coins-page">
      <div className="coins-chrome">
        <NavigationLink to="/shop" className="coins-back">
          <ArrowLeft size={17} aria-hidden="true" />
          Back to Shop
        </NavigationLink>
        <Button
          tone="secondary"
          disabled={fetching}
          onClick={() => {
            void snapshot.scope.queryClient.resetQueries({ queryKey: prefix });
          }}
        >
          {fetching ? 'Refreshing coins…' : 'Refresh coins'}
        </Button>
      </div>
      <section
        className={'coins-hero' + (account.isPending ? ' coins-hero--loading' : '')}
        aria-labelledby="coins-balance-heading"
      >
        <div className="coins-hero__main">
          <span className="coins-mark" aria-hidden="true" />
          <div className="coins-hero__copy">
            <h1 className="coins-hero__label" id="coins-balance-heading">
              Your balance
            </h1>
            {account.isPending ? (
              <LoadingState label="Loading coin balance…" />
            ) : account.isError ? (
              <Problem error={account.error} />
            ) : (
              <Balance value={account.data} />
            )}
          </div>
        </div>
        <div className="coins-hero__aside">
          <p>Coins have no cash value. They cannot be purchased or transferred.</p>
          {account.data && !account.isError && <Checked time={account.data.serverTime} />}
        </div>
      </section>
      <section className="coins-block coins-block--light" aria-labelledby="coins-missions-heading">
        <header className="coins-block__head">
          <h2 id="coins-missions-heading">Milestones</h2>
          <p>One-time coin rewards for streaming with Darve, added automatically.</p>
        </header>
        {missions.isPending ? (
          <LoadingState label="Loading coin missions…" />
        ) : missions.isError ? (
          <Problem error={missions.error} />
        ) : (
          <Missions value={missions.data} />
        )}
      </section>
      <section className="coins-history" aria-labelledby="coins-history-heading">
        <header className="coins-block__head">
          <h2 id="coins-history-heading">Coin history</h2>
          <p>Where your coins came from and what you spent them on. Most recent first.</p>
        </header>
        {history.isPending ? (
          <LoadingState label="Loading coin history…" />
        ) : rows === null ? (
          <Problem error={null} />
        ) : history.isError ? (
          <Problem error={history.error} />
        ) : rows.length === 0 ? (
          <ContentState kind="empty" title="No coin activity yet">
            <p>
              Qualifying mission rewards and any later adjustments will appear here after they are
              recorded.
            </p>
          </ContentState>
        ) : (
          <ol className="coins-ledger" aria-label="Recorded coin activity">
            {rows.map((row) => (
              <li key={row.id} className="coins-ledger__row">
                <div className="coins-ledger__when">
                  <strong>{ledgerLabel(row).title}</strong>
                  <span>
                    {ledgerLabel(row).detail} ·{' '}
                    <time dateTime={row.createdAt}>{coinTime(row.createdAt)}</time>
                  </span>
                </div>
                <div className="coins-ledger__amounts">
                  <strong className={row.delta.startsWith('-') ? 'is-minus' : 'is-plus'}>
                    {coinAmount(row.delta, true)}
                  </strong>
                  <span>{coinAmount(row.balance)} after</span>
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="coins-history__actions">
          <Button tone="secondary" onClick={reloadHistory} disabled={history.isFetching}>
            Reload history
          </Button>
          {history.hasNextPage && rows !== null && !history.isError && (
            <Button
              tone="secondary"
              disabled={history.isFetching || history.isError}
              onClick={() => {
                void history.fetchNextPage();
              }}
            >
              {history.isFetchingNextPage ? 'Loading more history…' : 'Load more history'}
            </Button>
          )}
        </div>
        {history.data?.pages[0] && <Checked time={history.data.pages[0].serverTime} />}
      </section>
    </div>
  );
}
