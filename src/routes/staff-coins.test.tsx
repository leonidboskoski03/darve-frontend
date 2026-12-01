import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { createStaffAccess } from '@/services/staff-access/index';
import { StaffCoinsRoute } from './staff-coins';
afterEach(cleanup);
it('redirects the legacy bots view to its own route', async () => {
  const access = createStaffAccess({ frontendOrigin: 'https://staff.example.test' });
  const router = createMemoryRouter(
    [
      { path: '/coins', element: <StaffCoinsRoute access={access} /> },
      { path: '/bots', element: <h1>Dedicated bots route</h1> },
    ],
    { initialEntries: ['/coins?view=bots'] },
  );
  render(<RouterProvider router={router} />);
  expect(await screen.findByRole('heading', { name: 'Dedicated bots route' })).toBeInTheDocument();
  expect(router.state.location.pathname).toBe('/bots');
});

it.each(['SUPPORT', 'OWNER_ADMIN'] as const)(
  'keeps bots guarded for %s without bot authority',
  (role) => {
    const access = createStaffAccess({ frontendOrigin: 'https://staff.example.test' });
    const snapshot = {
      ...access.getSnapshot(),
      phase: 'authenticated' as const,
      role,
      permissions: role === 'SUPPORT' ? ['bots.read'] : ['coins.read'],
    };
    const guarded = { ...access, getSnapshot: () => snapshot };
    const router = createMemoryRouter(
      [{ path: '/bots', element: <StaffCoinsRoute access={guarded} /> }],
      { initialEntries: ['/bots'] },
    );
    render(<RouterProvider router={router} />);
    expect(
      screen.getByRole('heading', { name: 'DarveBot accounts unavailable' }),
    ).toBeInTheDocument();
  },
);
