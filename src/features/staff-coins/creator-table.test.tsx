import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { createAuthorityScope } from '@/services/server-state/index';
import { CreatorTable } from './creator-table';
import { History } from './history';

const stamp = '2026-12-02T19:38:10.760Z';

it('loads the first creator page, appends older results, and debounces the prefix', async () => {
  const scope = createAuthorityScope('staff');
  const row = {
    id: 'one',
    displayName: 'Ada',
    lastActivityAt: stamp,
    balance: '9',
    state: 'synchronized' as const,
  };
  const creators = vi.fn((prefix: string, cursor: string | null) =>
    Promise.resolve({
      items: cursor
        ? [{ ...row, id: 'two', displayName: 'Bea' }]
        : prefix === 'Cy'
          ? [{ ...row, id: 'three', displayName: 'Cy' }]
          : [row],
      nextCursor: cursor || prefix ? null : 'older',
    }),
  );
  const select = vi.fn();
  const view = render(
    <QueryClientProvider client={scope.queryClient}>
      <CreatorTable
        client={{ scope, creators }}
        epoch={0}
        selected=""
        disabled={false}
        onSelect={select}
      />
    </QueryClientProvider>,
  );
  try {
    expect(await screen.findByRole('button', { name: 'Ada' })).toBeVisible();
    expect(creators).toHaveBeenCalledWith('', null, expect.any(AbortSignal));
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('button', { name: 'Bea' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Ada' })).toBeVisible();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'C' } });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Cy' } });
    expect(creators).toHaveBeenCalledTimes(2);
    fireEvent.click(await screen.findByRole('button', { name: 'Cy' }));
    await waitFor(() => expect(select).toHaveBeenCalledWith('three'));
    expect(creators).not.toHaveBeenCalledWith('C', null, expect.any(AbortSignal));
  } finally {
    view.unmount();
    scope.dispose();
  }
});

it('renders local time, signed coin units, reason and actor fallback', () => {
  render(
    <History
      items={[
        {
          revision: 2,
          createdAt: stamp,
          amount: '1',
          delta: '1',
          reason: 'Correction',
          actorName: 'Ada',
          actorRole: 'OWNER_ADMIN',
        },
        {
          revision: 1,
          createdAt: stamp,
          amount: '-5',
          delta: '-5',
          reason: 'Template redemption',
          actorRole: 'CREATOR',
        },
      ]}
      next={null}
      first={() => {}}
      advance={() => {}}
      disabled={false}
    />,
  );
  const [credit, debit] = screen.getAllByRole('listitem');
  expect(credit).toHaveTextContent('+1 coin · Correction · by Ada');
  expect(debit).toHaveTextContent('−5 coins · Template redemption · by Creator');
  const time = within(credit!).getByText(/Dec 2|Dec 3/);
  expect(time).toHaveAttribute('datetime', stamp);
  expect(time).not.toHaveTextContent(stamp);
});
