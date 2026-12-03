import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { createStaffAccess } from '@/services/staff-access/index';
import { createStaffAdminClient } from '@/services/staff-admin/index';
import { MemberActions } from './directory';
import { useAdminCommand } from './use-command';

const member = {
  id: '928ffe73-99c6-46ab-90a2-7a76264a3f9f',
  role: 'SUPPORT' as const,
  active: true,
  revision: 1,
  displayName: 'Original staff name',
};
const origin = 'https://staff.example.test';
const started: ReturnType<typeof createStaffAccess>[] = [];
async function setup(owner: boolean) {
  const send = vi.fn<NonNullable<Parameters<typeof createStaffAccess>[0]['fetcher']>>((input) => {
    const url = input instanceof Request ? input.url : input.toString();
    const now = new Date();
    const staff = {
      id: 'eb44c976-c64f-414b-83c9-cd4ae288e85e',
      role: owner ? 'OWNER_ADMIN' : 'SUPPORT',
      revision: 1,
    };
    const data = url.endsWith('/session')
      ? {
          state: 'authenticated',
          staff,
          permissions: owner ? ['staff.manage'] : [],
          expiresAt: new Date(now.getTime() + 60_000).toISOString(),
          authenticatedAt: now.toISOString(),
          csrfToken: 'x'.repeat(43),
        }
      : url.endsWith('/email-code')
        ? { state: 'none_pending' }
        : { id: member.id, role: member.role, active: true, revision: 2 };
    return Promise.resolve(
      new Response(JSON.stringify({ schemaVersion: 1, serverTime: now.toISOString(), data }), {
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  const access = createStaffAccess({
    origin,
    frontendOrigin: origin,
    authorizationEndpoint: 'https://identity.example.test/authorize',
    fetcher: send,
  });
  started.push(access);
  access.start();
  await access.inspect();
  const client = createStaffAdminClient(access, origin);
  const refresh = vi.fn();
  function DirectoryRow() {
    const command = useAdminCommand(client, refresh);
    return (
      <>
        <MemberActions client={client} member={member} command={command} />
        <p>{command.notice}</p>
      </>
    );
  }
  render(<DirectoryRow />);
  return { send, refresh };
}

afterEach(() => {
  cleanup();
  for (const access of started.splice(0)) access.stop();
});

it('lets an owner review a display name and required reason before saving', async () => {
  const { send, refresh } = await setup(true);
  fireEvent.click(screen.getByRole('button', { name: 'Edit display name' }));
  const name = screen.getByRole('textbox', { name: 'Display name' });
  expect(name).toHaveValue(member.displayName);
  fireEvent.change(name, { target: { value: 'Updated staff name' } });
  const save = screen.getByRole('button', { name: 'Save display name' });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByRole('textbox', { name: /Reason for changing/ }), {
    target: { value: 'Directory correction' },
  });
  fireEvent.click(save);
  await screen.findByText(/server recorded this exact request/);
  expect(send).toHaveBeenCalledWith(
    origin + '/admin/v1/staff/' + member.id + '/display-name',
    expect.objectContaining({ method: 'POST' }),
  );
  expect(refresh).toHaveBeenCalledOnce();
});

it('hides the display name edit control from Support', async () => {
  await setup(false);
  expect(screen.queryByRole('button', { name: 'Edit display name' })).not.toBeInTheDocument();
});
