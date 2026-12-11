import type { ColumnPoint } from './analytics-charts';
import { moneyText } from '@/services/reporting/index';
import type { DashboardMoneyDto, DashboardSeriesDto } from '@/services/contracts/index';

type Currency = DashboardMoneyDto['currency'];
const utc = (civil: string) => Date.parse(civil + 'T00:00:00.000Z');
const short = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const long = new Intl.DateTimeFormat('en', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const monthName = new Intl.DateTimeFormat('en', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Axis label and tooltip heading for one series bucket. */
export function bucketLabels(bucket: DashboardSeriesDto['bucket'], start: string) {
  const date = new Date(utc(start));
  if (bucket === 'day') return { label: short.format(date), title: long.format(date) };
  if (bucket === 'week')
    return { label: short.format(date), title: 'Week of ' + short.format(date) };
  if (bucket === 'month') return { label: monthName.format(date), title: monthName.format(date) };
  return { label: start.slice(0, 4), title: start.slice(0, 4) };
}

/** Compact currency for axis ticks; amounts are minor units (2 decimals for EUR and USD). */
export function compactMoney(minor: number, currency: Currency) {
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(minor / 100);
}

/** One column per series bucket: gross contributions in one currency (zero when none). */
export function moneyColumns(series: DashboardSeriesDto, currency: Currency): ColumnPoint[] {
  return series.points.map((point) => {
    const entry = point.contributions.find((item) => item.currency === currency);
    return {
      key: point.start,
      ...bucketLabels(series.bucket, point.start),
      value: entry ? Number(entry.grossContributions) : 0,
      display: moneyText(entry?.grossContributions ?? '0', currency),
      note: entry
        ? `${entry.paymentCount} payment${entry.paymentCount === 1 ? '' : 's'}`
        : undefined,
    };
  });
}
