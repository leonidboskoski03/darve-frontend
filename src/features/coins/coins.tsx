import { TitleRow } from '@/design-system/info-tip';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, ChevronLeft, ChevronRight } from 'lucide-react';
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
        {/* Only while some coins are still being verified does the recorded total differ. */}
        {value.data.spendableBalance !== value.data.balance && (
          <div className="coins-hero__recorded">
            <dt>Recorded balance</dt>
            <dd>{coinAmount(value.data.balance)} coins</dd>
          </div>
        )}
      </dl>
      {!value.data.redemptionAllowed && (
        <p className="coins-hero__meta">
          New template redemptions are currently unavailable for this account.
        </p>
      )}
      {value.data.state !== 'synchronized' && (
        <div className="coins-hero__state">
          <span className={'coins-pill coins-pill--' + state.tone}>{state.label}</span>
          <p>{state.description}</p>
        </div>
      )}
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

/** Rows shown per page in Milestones and Coin history. */
const PAGE_SIZE = 5;

function Pager({
  label,
  page,
  hasNext,
  busy = false,
  previous,
  next,
  previousLabel,
  nextLabel,
}: {
  label: string;
  page: number;
  hasNext: boolean;
  busy?: boolean;
  previous: () => void;
  next: () => void;
  previousLabel: string;
  nextLabel: string;
}) {
  return (
    <nav className="coins-pager" aria-label={label}>
      <button
        type="button"
        className="coins-pager__arrow coins-pager__arrow--previous"
        aria-label={previousLabel}
        hidden={page === 0}
        disabled={page === 0 || busy}
        onClick={previous}
      >
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="coins-pager__arrow coins-pager__arrow--next"
        aria-label={nextLabel}
        hidden={!hasNext}
        disabled={!hasNext || busy}
        onClick={next}
      >
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
}

function Missions({ value }: { value: CoinMissionsResponse }) {
  const mission = (id: MissionId) => value.data.missions.find((item) => item.id === id)!;
  const progress = value.data.progress;
  // All six missions; the suggestion milestone being worked on is highlighted with its progress.
  const rows = [...firstIds, ...ideaIds];
  const active = ideaIds.find((id) => !mission(id).completed) ?? null;
  const [page, setPage] = useState(0);
  const pageCount = Math.ceil(rows.length / PAGE_SIZE);
  const current = Math.min(page, pageCount - 1);
  return (
    <>
      <ul className="coins-track coins-track--compact" aria-label="Milestones">
        {rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((id) => {
          const row = mission(id);
          const target = missionDetails[id].target;
          const working = id === active;
          const done = target ? Math.min(progress, target) : 0;
          const locked = !row.completed && target !== undefined && !working;
          return (
            <li
              key={id}
              className={
                'coins-track__item' +
                (row.completed
                  ? ' is-complete'
                  : working
                    ? ' is-active'
                    : locked
                      ? ' is-locked'
                      : '')
              }
            >
              <span
                className="coins-track__mark"
                role="img"
                aria-label={row.completed ? 'Completed' : working ? 'In progress' : 'Not completed'}
              >
                {row.completed ? <Check size={14} strokeWidth={2.75} aria-hidden="true" /> : null}
              </span>
              <div className="coins-track__name">
                <h3>{missionDetails[id].title}</h3>
                {working && target ? (
                  <div className="coins-track__progress">
                    <div
                      className="coins-milestone__track"
                      role="progressbar"
                      aria-label={missionDetails[id].title + ' progress'}
                      aria-valuemin={0}
                      aria-valuemax={target}
                      aria-valuenow={done}
                    >
                      <span style={{ width: (done / target) * 100 + '%' }} />
                    </div>
                    <span>
                      {done.toLocaleString('en')} / {target.toLocaleString('en')}
                    </span>
                  </div>
                ) : null}
              </div>
              <Reward
                completed={row.completed}
                amount={row.completed ? row.earned : row.currentReward}
              />
            </li>
          );
        })}
      </ul>
      {pageCount > 1 ? (
        <Pager
          label="Milestone pages"
          page={current}
          hasNext={current < pageCount - 1}
          previous={() => setPage(current - 1)}
          next={() => setPage(current + 1)}
          previousLabel="Previous milestones"
          nextLabel="More milestones"
        />
      ) : null}
    </>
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
  const pages = history.data?.pages ?? [];
  // Every loaded page is still checked together, so overlaps are never hidden.
  const rows = ledgerRows(pages);
  const [pageIndex, setPageIndex] = useState(0);
  const loaded = rows ?? [];
  const page = Math.min(pageIndex, Math.max(Math.ceil(loaded.length / PAGE_SIZE) - 1, 0));
  const start = page * PAGE_SIZE;
  const shown = loaded.slice(start, start + PAGE_SIZE);
  const hasNext = loaded.length > start + PAGE_SIZE || Boolean(history.hasNextPage);
  // Keep loading backend pages until the shown page is full or the history ends.
  const { hasNextPage, isFetching, isError, fetchNextPage } = history;
  const wanted = (pageIndex + 1) * PAGE_SIZE;
  useEffect(() => {
    if (rows !== null && loaded.length < wanted && hasNextPage && !isFetching && !isError)
      void fetchNextPage();
  }, [rows, loaded.length, wanted, hasNextPage, isFetching, isError, fetchNextPage]);
  const nextPage = () => setPageIndex(page + 1);
  const firstPage = () => {
    setPageIndex(0);
    void snapshot.scope.queryClient.resetQueries({ queryKey: historyKey, exact: true });
  };
  return (
    <div className="coins-page">
      <div className="coins-chrome">
        <NavigationLink to="/shop" className="coins-back">
          <ArrowLeft size={17} aria-hidden="true" />
          Back to Shop
        </NavigationLink>
      </div>
      <section
        className={'coins-hero' + (account.isPending ? ' coins-hero--loading' : '')}
        aria-labelledby="coins-balance-heading"
      >
        <div className="coins-hero__main">
          <span className="coins-mark" aria-hidden="true" />
          <div className="coins-hero__copy">
            <TitleRow
              topic="coins"
              info="Coins unlock overlay templates in the Shop. Your balance and recent coin activity are shown here."
            >
              <h1 className="coins-hero__label" id="coins-balance-heading">
                Your balance
              </h1>
            </TitleRow>
            {account.isPending ? (
              <LoadingState label="Loading coin balance…" />
            ) : account.isError ? (
              <Problem error={account.error} />
            ) : (
              <Balance value={account.data} />
            )}
          </div>
        </div>
      </section>
      <section className="coins-block coins-block--light" aria-labelledby="coins-missions-heading">
        <header className="coins-block__head">
          <h2 id="coins-missions-heading">Milestones</h2>
          <p>Small rewards for streaming with Darve.</p>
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
            {shown.map((row) => (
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
        {rows === null || history.isError ? (
          <div className="coins-history__actions">
            <Button tone="secondary" onClick={firstPage} disabled={history.isFetching}>
              Back to the first page
            </Button>
          </div>
        ) : hasNext || page > 0 ? (
          <Pager
            label="Coin history pages"
            page={page}
            hasNext={hasNext}
            busy={history.isFetching}
            previous={() => setPageIndex(page - 1)}
            next={nextPage}
            previousLabel="Newer entries"
            nextLabel="Older entries"
          />
        ) : null}
      </section>
    </div>
  );
}
