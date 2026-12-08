import { expect, it } from 'vitest';
import { coinAmount, ledgerRows, coinTime, ledgerLabel, coinAlerts } from './model';
import type { CoinLedgerResponse } from '@/services/coins/index';
it('keeps large exact coin values, signed changes, zero and unknown distinct', () => {
  expect(coinAmount('9223372036854775807')).toBe('9,223,372,036,854,775,807');
  expect(coinAmount('9007199254740993', true)).toBe('+9,007,199,254,740,993');
  expect(coinAmount('-5', true)).toBe('−5');
  expect(coinAmount('0')).toBe('0');
  expect(coinAmount(null)).toBe('Unconfirmed');
  expect(() => coinAmount('01')).toThrow();
});
const page = (revision: number, id: string, cursor: string | null = null): CoinLedgerResponse => ({
  schemaVersion: 1,
  serverTime: '2026-11-04T12:00:00.000Z',
  data: {
    items: [
      {
        id,
        revision,
        delta: '1',
        balance: String(revision),
        kind: 'mission',
        createdAt: '2026-11-04T12:00:00.000Z',
      },
    ],
    nextCursor: cursor,
  },
});
it('preserves ordered authoritative ledger pages without silently merging overlaps', () => {
  expect(ledgerRows([page(3, 'a', 'next'), page(2, 'b')])?.map((row) => row.revision)).toEqual([
    3, 2,
  ]);
  expect(ledgerRows([page(3, 'a', 'next'), page(2, 'a')])).toBeNull();
  expect(ledgerRows([page(3, 'a', 'next'), page(4, 'b')])).toBeNull();
  expect(ledgerRows([page(3, 'a', 'same'), page(2, 'b', 'same')])).toBeNull();
  expect(ledgerRows([])).toEqual([]);
});
it('formats recorded time with a zone', () => {
  expect(coinTime('2026-11-04T12:00:00.000Z', 'America/Los_Angeles')).toContain('4:00 AM PST');
});
it('says what each history entry was for', () => {
  const base = {
    id: '00000000-0000-4000-8000-000000000001',
    revision: 1,
    balance: '10',
    createdAt: '2026-12-07T18:10:00.000Z',
  };
  expect(
    ledgerLabel({ ...base, kind: 'mission', delta: '60', mission: 'funding.first_goal' }),
  ).toEqual({ title: 'First funded challenge', detail: 'Mission reward' });
  expect(
    ledgerLabel({
      ...base,
      kind: 'redemption',
      delta: '-50',
      template: { id: 'stardust', name: 'Stardust' },
    }).title,
  ).toBe('Unlocked Stardust');
  expect(ledgerLabel({ ...base, kind: 'redemption', delta: '-50' }).title).toBe(
    'Unlocked an overlay look',
  );
  expect(ledgerLabel({ ...base, kind: 'adjustment', delta: '1' }).title).toBe(
    'Added by Darve support',
  );
  expect(ledgerLabel({ ...base, kind: 'adjustment', delta: '-1' }).title).toBe(
    'Removed by Darve support',
  );
});
it('announces only new mission rewards and support changes, oldest first', () => {
  const at = '2026-12-08T10:00:00.000Z';
  const rows = [
    {
      id: '00000000-0000-4000-8000-000000000004',
      revision: 4,
      delta: '-50',
      balance: '60',
      kind: 'redemption' as const,
      createdAt: at,
    },
    {
      id: '00000000-0000-4000-8000-000000000003',
      revision: 3,
      delta: '10',
      balance: '110',
      kind: 'adjustment' as const,
      createdAt: at,
    },
    {
      id: '00000000-0000-4000-8000-000000000002',
      revision: 2,
      delta: '100',
      balance: '100',
      kind: 'mission' as const,
      mission: 'funding.first_goal' as const,
      createdAt: at,
    },
    {
      id: '00000000-0000-4000-8000-000000000001',
      revision: 1,
      delta: '50',
      balance: '0',
      kind: 'mission' as const,
      createdAt: at,
    },
  ];
  expect(coinAlerts(rows, 1)).toEqual([
    { title: 'Mission completed', body: 'First funded challenge: +100 coins' },
    { title: 'Coins added', body: 'Darve support added 10 coins.' },
  ]);
  expect(coinAlerts(rows, 4)).toEqual([]);
});
