import {
  CoinReadError,
  coinAmount,
  type CoinMissionsResponse,
  type CoinLedgerResponse,
} from '@/services/coins/index';

type MissionId = CoinMissionsResponse['data']['missions'][number]['id'];
export const missionDetails: Record<
  MissionId,
  { title: string; description: string; target?: number }
> = {
  'collection.first_success': {
    title: 'First successful collection',
    description: 'Finish a collection with an eligible published suggestion.',
  },
  'funding.first_goal': {
    title: 'First funded challenge',
    description: 'Have a challenge’s funding goal recorded as reached.',
  },
  'completion.first_declaration': {
    title: 'First completion declaration',
    description: 'Make your first valid challenge completion declaration.',
  },
  'suggestions.10': {
    title: '10 qualifying suggestions',
    description: 'Build your first set of qualifying viewer ideas.',
    target: 10,
  },
  'suggestions.100': {
    title: '100 qualifying suggestions',
    description: 'Keep collecting eligible ideas from your viewers.',
    target: 100,
  },
  'suggestions.1000': {
    title: '1,000 qualifying suggestions',
    description: 'Reach the recorded suggestion milestone.',
    target: 1000,
  },
};
export { coinAmount, coinTime } from '@/services/coins/index';
export function coinProblem(error: unknown) {
  if (error instanceof CoinReadError) {
    if (error.failure.status === 404) return 'Coin information is unavailable on this server.';
    if (error.failure.status === 400)
      return 'This history page has expired or changed. Go back to the first page.';
    if (error.failure.status === 429)
      return 'Too many requests. Wait before refreshing coin information.';
    if (
      error.failure.status === 401 ||
      error.failure.status === 403 ||
      error.failure.category === 'authority'
    )
      return 'Darve could not authorize this rewards action.';
    if (error.failure.status === 503)
      return 'Coin information is temporarily unavailable. Refresh it when the service is ready.';
  }
  return 'Coin information could not be verified. Refresh it before relying on these values.';
}
/** Do not silently merge duplicate or overlapping pages into a fabricated ledger. */
export function ledgerRows(pages: CoinLedgerResponse[]) {
  const ids = new Set<string>(),
    cursors = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  const rows: CoinLedgerResponse['data']['items'] = [];
  for (const page of pages) {
    const cursor = page.data.nextCursor;
    if (cursor && cursors.has(cursor)) return null;
    if (cursor) cursors.add(cursor);
    for (const row of page.data.items) {
      if (ids.has(row.id) || row.revision >= previous) return null;
      ids.add(row.id);
      previous = row.revision;
      rows.push(row);
    }
  }
  return rows;
}

type LedgerRow = CoinLedgerResponse['data']['items'][number];
/** What a coin history entry was for, in words a creator understands. */
export function ledgerLabel(row: LedgerRow): { title: string; detail: string } {
  if (row.kind === 'mission')
    return {
      title: row.mission ? missionDetails[row.mission].title : 'Mission completed',
      detail: 'Mission reward',
    };
  if (row.kind === 'redemption')
    return {
      title: row.template ? 'Unlocked ' + row.template.name : 'Unlocked an overlay look',
      detail: 'Spent on an overlay look',
    };
  return row.delta.startsWith('-')
    ? { title: 'Removed by Darve support', detail: 'Balance correction' }
    : { title: 'Added by Darve support', detail: 'Balance correction' };
}

/** Notifications for coins that arrived after the last seen ledger revision (oldest first). */
export function coinAlerts(rows: LedgerRow[], seenRevision: number) {
  return rows
    .filter((row) => row.revision > seenRevision && row.kind !== 'redemption')
    .sort((a, b) => a.revision - b.revision)
    .map((row) => {
      const amount = coinAmount(row.delta.replace('-', ''));
      if (row.kind === 'mission')
        return {
          title: 'Mission completed',
          body:
            (row.mission ? missionDetails[row.mission].title + ': ' : '') + '+' + amount + ' coins',
        };
      return row.delta.startsWith('-')
        ? { title: 'Coins removed', body: 'Darve support removed ' + amount + ' coins.' }
        : { title: 'Coins added', body: 'Darve support added ' + amount + ' coins.' };
    });
}
