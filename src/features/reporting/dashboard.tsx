import { ContentState } from '@/design-system/content-state';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  RefreshCw,
  Target,
  Trophy,
  Wallet,
} from 'lucide-react';
import { NavigationLink } from '@/design-system/navigation-link';
import { useMemo, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/design-system/button';
import { IconButton } from '@/design-system/icon-button';
import { InfoTip } from '@/design-system/info-tip';
import { SegmentedControl } from '@/design-system/segmented-control';
import {
  createReportingClient,
  moneyText,
  reportingQuery,
  ReportingError,
  reportTime,
  type DashboardQuery,
} from '@/services/reporting/index';
import type { DashboardMoneyDto } from '@/services/contracts/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { ReportProblem } from './common';
import { SourcePicker } from './source-picker';
import { ColumnChart, Funnel, type ColumnPoint } from './analytics-charts';
import { bucketLabels, compactMoney, moneyColumns } from './analytics-series';
import './reporting.css';
import './analytics-overview.css';

const activityLabels = {
  challenge_accepted: 'Challenge accepted',
  goal_recognized: 'Goal reached',
  streamer_declared: 'Marked as completed',
  provider_success_reference: 'Contribution received',
};

type Currency = DashboardMoneyDto['currency'];
type Preset = '7' | '30' | '90' | '365' | 'custom';
const presets: { value: Preset; label: string }[] = [
  { value: '7', label: '7 days' },
  { value: '30', label: '30 days' },
  { value: '90', label: '90 days' },
  { value: '365', label: '12 months' },
  { value: 'custom', label: 'Custom' },
];

const DAY = 86_400_000;
const utc = (civil: string) => Date.parse(civil + 'T00:00:00.000Z');
const civil = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** Today's calendar date in the reporting time zone. */
function today(timeZone: string) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return civil(Date.now());
  }
}
function presetOf(input: DashboardQuery): Preset {
  if (!input.fromDate || !input.throughDate) return '30';
  if (input.throughDate !== today(input.timeZone)) return 'custom';
  const days = Math.round((utc(input.throughDate) - utc(input.fromDate)) / DAY) + 1;
  return (['7', '30', '90', '365'] as const).find((n) => Number(n) === days) ?? 'custom';
}

const short = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
/** "Nov 11 – Dec 10, 2026"; both years when they differ. */
function rangeText(from: string, through: string) {
  const a = new Date(utc(from));
  const b = new Date(utc(through));
  const sameYear = from.slice(0, 4) === through.slice(0, 4);
  if (from === through) return `${short.format(b)}, ${through.slice(0, 4)}`;
  return sameYear
    ? `${short.format(a)} – ${short.format(b)}, ${through.slice(0, 4)}`
    : `${short.format(a)}, ${from.slice(0, 4)} – ${short.format(b)}, ${through.slice(0, 4)}`;
}
function StatCard({
  icon: Icon,
  label,
  info,
  value,
  note,
}: {
  icon: typeof Wallet;
  label: string;
  info: string;
  value: ReactNode;
  note: string;
}) {
  return (
    <article className="analytics-stat">
      <header>
        <span>{label}</span>
        <InfoTip topic={label} label={info} />
        <Icon size={16} aria-hidden="true" className="analytics-stat__icon" />
      </header>
      <strong>{value}</strong>
      <p>{note}</p>
    </article>
  );
}

export function Dashboard({
  session,
  snapshot,
  input,
  onApply,
}: {
  session: CreatorSession;
  snapshot: CreatorSnapshot;
  input: DashboardQuery;
  onApply: (value: DashboardQuery) => void;
}) {
  const client = useMemo(() => createReportingClient(session), [session]);
  const validation = useMemo(() => {
    try {
      return reportingQuery(input);
    } catch (error) {
      return error as ReportingError;
    }
  }, [input]);
  const preset = presetOf(input);
  const [custom, setCustom] = useState(preset === 'custom');
  const [draft, setDraft] = useState({
    fromDate: input.fromDate ?? '',
    throughDate: input.throughDate ?? '',
  });
  const [problem, setProblem] = useState<unknown>(null);
  const [choosingSource, setChoosingSource] = useState(false);
  const [currency, setCurrency] = useState<Currency | null>(null);
  const query = useQuery({
    queryKey: snapshot.scope.key(['dashboard', input]),
    enabled: !(validation instanceof ReportingError),
    queryFn: ({ signal }) => client.summary(input, signal),
    retry: false,
  });
  const apply = (next: Partial<DashboardQuery>) => {
    setProblem(null);
    try {
      const merged = { ...input, ...next };
      onApply(
        reportingQuery({
          timeZone: merged.timeZone,
          ...(merged.fromDate ? { fromDate: merged.fromDate } : {}),
          ...(merged.throughDate ? { throughDate: merged.throughDate } : {}),
          ...(merged.broadcastId ? { broadcastId: merged.broadcastId } : {}),
        }),
      );
    } catch (error) {
      setProblem(error);
    }
  };
  const choosePreset = (value: Preset) => {
    if (value === 'custom') return setCustom(true);
    setCustom(false);
    const through = today(input.timeZone);
    apply({ fromDate: civil(utc(through) - (Number(value) - 1) * DAY), throughDate: through });
  };

  const value = !query.isError ? query.data?.data : undefined;
  const rows = value?.history.contributionsByCurrency ?? [];
  const row = rows.find((item) => item.currency === currency) ?? rows[0];
  const shown: Currency = row?.currency ?? 'EUR';
  const reviewCount = (value?.paymentsNeedingTimingReviewByCurrency ?? []).reduce(
    (sum, item) => sum + item.paymentCount,
    0,
  );
  const series = value?.series;
  const moneyPoints = series ? moneyColumns(series, shown) : [];
  const challengePoints: ColumnPoint[] = (series?.points ?? []).map((point) => ({
    key: point.start,
    ...bucketLabels(series!.bucket, point.start),
    value: point.acceptedChallenges,
    display: `${point.acceptedChallenges} accepted`,
    note: `${point.fundedChallenges} funded · ${point.completedChallenges} completed`,
  }));
  const per = series?.bucket === 'day' ? 'day' : (series?.bucket ?? 'day');

  return (
    <div className="analytics">
      <div className="an-filters" role="group" aria-label="Analytics filters">
        <SegmentedControl
          label="Period"
          className="an-period-picker"
          options={presets}
          value={custom ? 'custom' : preset}
          onChange={choosePreset}
        />
        <details
          className="an-source"
          onToggle={(event) => setChoosingSource(event.currentTarget.open)}
        >
          <summary>
            {input.broadcastId ? 'One broadcast' : 'All broadcasts'}
            <ChevronDown size={14} aria-hidden="true" />
          </summary>
          {choosingSource && (
            <div className="an-source__panel">
              {input.broadcastId ? (
                <Button
                  tone="secondary"
                  className="an-source__all"
                  onClick={() => apply({ broadcastId: undefined })}
                >
                  Show all broadcasts
                </Button>
              ) : null}
              <SourcePicker
                session={session}
                snapshot={snapshot}
                value={input.broadcastId ?? ''}
                onChange={(broadcastId) => apply({ broadcastId: broadcastId || undefined })}
              />
            </div>
          )}
        </details>
        <IconButton
          label="Refresh analytics"
          busy={query.isFetching}
          disabled={validation instanceof ReportingError}
          onClick={() => {
            void query.refetch();
          }}
          className="an-filters__refresh"
        >
          <RefreshCw size={16} aria-hidden="true" />
        </IconButton>
        {custom ? (
          <form
            className="an-custom"
            onSubmit={(event) => {
              event.preventDefault();
              apply({ fromDate: draft.fromDate, throughDate: draft.throughDate });
            }}
          >
            <label className="ds-field">
              <span className="ds-field__label">From</span>
              <input
                className="ds-input"
                type="date"
                required
                value={draft.fromDate}
                max={draft.throughDate || today(input.timeZone)}
                onChange={(event) => setDraft({ ...draft, fromDate: event.target.value })}
              />
            </label>
            <label className="ds-field">
              <span className="ds-field__label">To</span>
              <input
                className="ds-input"
                type="date"
                required
                value={draft.throughDate}
                min={draft.fromDate || undefined}
                max={today(input.timeZone)}
                onChange={(event) => setDraft({ ...draft, throughDate: event.target.value })}
              />
            </label>
            <Button type="submit" tone="secondary">
              Show
            </Button>
          </form>
        ) : null}
      </div>
      <ReportProblem error={problem} />
      <ReportProblem error={validation instanceof ReportingError ? validation : query.error} />
      {query.isPending && !(validation instanceof ReportingError) && (
        <p role="status">Loading analytics…</p>
      )}
      {value && (
        <>
          <p className="an-period">
            {rangeText(value.period.fromDate, value.period.throughDate)}
            {value.period.includesPartialToday ? ' (today so far)' : ''}
          </p>
          <div className="analytics-stats">
            <StatCard
              icon={Wallet}
              label="Contributions"
              info="Everything viewers paid in verified payments during these dates."
              value={row ? moneyText(row.grossContributions, row.currency) : '—'}
              note={row ? `${row.paymentCount.toLocaleString('en')} payments` : 'No payments yet'}
            />
            <StatCard
              icon={Trophy}
              label="Accepted challenges"
              info="Challenges you accepted during the selected dates."
              value={value.history.acceptedChallenges.toLocaleString('en')}
              note="Picked from chat ideas"
            />
            <StatCard
              icon={Target}
              label="Funded challenges"
              info="Challenges that reached their funding goal during these dates."
              value={value.history.historicallyFundedChallenges.toLocaleString('en')}
              note="Reached their goal"
            />
            <StatCard
              icon={CheckCircle2}
              label="Completed challenges"
              info="Challenges you marked as completed after doing them on stream."
              value={value.history.streamerDeclaredCompletions.toLocaleString('en')}
              note="Done on stream"
            />
          </div>
          <div className="an-grid">
            <section className="analytics-card an-main" aria-labelledby="an-money-title">
              <header className="analytics-card__head">
                <div>
                  <h2 id="an-money-title">Contributions per {per}</h2>
                  <p className="analytics-card__lede">Gross amount viewers paid, {shown}.</p>
                </div>
                {rows.length > 1 ? (
                  <SegmentedControl
                    label="Currency"
                    options={rows.map((item) => ({ value: item.currency, label: item.currency }))}
                    value={shown}
                    onChange={setCurrency}
                  />
                ) : null}
              </header>
              <ColumnChart
                points={moneyPoints}
                tickLabel={(tick) => compactMoney(tick, shown)}
                caption={`Contributions per ${per} in ${shown}`}
                valueHeader={`Contributions (${shown})`}
              />
            </section>
            <section className="analytics-card" aria-labelledby="an-funnel-title">
              <h2 id="an-funnel-title">From accepted to completed</h2>
              <p className="analytics-card__lede">How far your challenges got in these dates.</p>
              <Funnel
                steps={[
                  {
                    label: 'Accepted',
                    value: value.history.acceptedChallenges,
                    hint: 'Challenges you picked from chat ideas.',
                  },
                  {
                    label: 'Funded',
                    value: value.history.historicallyFundedChallenges,
                    hint: 'Reached their funding goal.',
                  },
                  {
                    label: 'Completed',
                    value: value.history.streamerDeclaredCompletions,
                    hint: 'Marked completed after doing them on stream.',
                  },
                ]}
              />
            </section>
            <section className="analytics-card an-main" aria-labelledby="an-challenges-title">
              <h2 id="an-challenges-title">Challenges accepted per {per}</h2>
              <p className="analytics-card__lede">Hover a bar to see funded and completed.</p>
              <ColumnChart
                points={challengePoints}
                tickLabel={(tick) => tick.toLocaleString('en')}
                caption={`Challenges accepted per ${per}`}
                valueHeader="Accepted challenges"
              />
            </section>
            <section className="analytics-card" aria-labelledby="analytics-activity">
              <div className="analytics-card__head">
                <h2 id="analytics-activity">Recent activity</h2>
                <NavigationLink to="/challenges">Open history</NavigationLink>
              </div>
              {value.recentActivity.items.length === 0 ? (
                <ContentState kind="empty" title="No activity yet" icon={Activity} compact>
                  Nothing happened in these dates.
                </ContentState>
              ) : (
                <ol className="report-activity">
                  {value.recentActivity.items.slice(0, 6).map((item, index) => (
                    <li key={`${item.kind}:${item.id}:${index}`}>
                      <a href={'/challenges/' + item.challengeId}>{activityLabels[item.kind]}</a>
                      <time dateTime={item.occurredAt}>{reportTime(item.occurredAt)}</time>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
          {value.currentStream.selection !== 'not_selected' ? (
            <section className="analytics-card" aria-labelledby="analytics-broadcast">
              <h2 id="analytics-broadcast">Broadcast summary</h2>
              <p className="analytics-card__lede">
                {value.currentStream.provider} · last seen {value.currentStream.state}
                {value.currentStream.liveViewers?.availability === 'available'
                  ? ` · ${value.currentStream.liveViewers.value?.toLocaleString('en')} viewers right now`
                  : ''}
              </p>
              {value.currentStream.totals ? (
                <dl className="analytics-rows">
                  <div>
                    <dt>Accepted challenges</dt>
                    <dd>{value.currentStream.totals.acceptedChallenges}</dd>
                  </div>
                  <div>
                    <dt>Funded challenges</dt>
                    <dd>{value.currentStream.totals.historicallyFundedChallenges}</dd>
                  </div>
                  {value.currentStream.totals.contributionsByCurrency.map((item) => (
                    <div key={item.currency}>
                      <dt>Contributions · {item.currency}</dt>
                      <dd>{moneyText(item.grossContributions, item.currency)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>Broadcast totals are unavailable.</p>
              )}
              {input.broadcastId ? (
                <NavigationLink to={'/support?context=broadcast&resource=' + input.broadcastId}>
                  Get help with this broadcast
                </NavigationLink>
              ) : null}
            </section>
          ) : null}
          <p className="analytics-updated">
            Gross amounts before fees and payouts
            {reviewCount
              ? ` · ${reviewCount} payments without a reliable time aren’t included`
              : ''}
            {' · '}Updated <time dateTime={value.dataAsOf}>{reportTime(value.dataAsOf)}</time> ·{' '}
            {value.period.timeZone}
            <InfoTip
              topic="reporting details"
              label={`Server interval ${value.period.startInclusive} to ${value.period.endExclusive} (end excluded). Data through ${value.period.dataThrough}.`}
            />
          </p>
        </>
      )}
    </div>
  );
}
