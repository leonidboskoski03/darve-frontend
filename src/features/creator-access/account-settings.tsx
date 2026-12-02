import { useMemo, useState } from 'react';
import { UserRound } from 'lucide-react';
import { createCreatorAccessClient, type Connection } from '@/services/creator-access/index';
import type { SessionProfile } from '@/services/contracts/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import { useCreatorConnections } from './connection-query';
import { providers } from './provider-options';
import './account-settings.css';

const PROVIDER_ICONS = {
  twitch: (
    <path d="M4 2 2 7v14h5v3l4-3h4l7-7V2H4Zm16 11-4 4h-5l-3 3v-3H4V4h16v9Zm-3-6h-2v6h2V7Zm-5 0h-2v6h2V7Z" />
  ),
  kick: <path d="M3 3h6v7l5-7h7l-7 9 7 9h-7l-5-7v7H3V3Z" />,
  youtube: (
    <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.9 4.7 12 4.7 12 4.7s-5.9 0-7.6.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.7.5 7.6.5 7.6.5s5.9 0 7.6-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z" />
  ),
} as const;

const PROFILE_EDIT_URLS = {
  twitch: 'https://dashboard.twitch.tv/settings/profile',
  kick: 'https://kick.com/settings/profile',
  youtube: 'https://www.youtube.com/account',
} as const;

type ConnectedProvider = {
  id: keyof typeof PROVIDER_ICONS;
  label: string;
  editUrl: (typeof PROFILE_EDIT_URLS)[keyof typeof PROFILE_EDIT_URLS];
};

function handleFromName(name: string | null | undefined) {
  const base =
    name
      ?.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '') ?? '';
  return base ? `@${base}` : '@creator';
}

function usableConnection(connection: Connection) {
  return (
    connection.grantState === 'usable' &&
    !connection.reauthorizationRequired &&
    connection.channels.length > 0
  );
}

function useConnectedProviders(session: CreatorSession, scope: CreatorSnapshot['scope']) {
  const [client] = useState(() => createCreatorAccessClient({ origin: session.origin!, session }));
  const query = useCreatorConnections(client, scope);
  const connected = useMemo(() => {
    const rows = new Map<string, Connection>();
    for (const page of query.data?.pages ?? [])
      for (const row of page.items)
        if ((rows.get(row.id)?.version ?? 0) <= row.version) rows.set(row.id, row);
    return providers
      .map((provider) => {
        const match = [...rows.values()].find(
          (row) => row.provider === provider.id && usableConnection(row),
        );
        return match
          ? {
              id: provider.id,
              label: provider.label,
              editUrl: PROFILE_EDIT_URLS[provider.id],
            }
          : null;
      })
      .filter((row): row is ConnectedProvider => row !== null);
  }, [query.data]);

  return { query, connected };
}

function ProviderBadges({
  connected,
  loading,
  error,
}: {
  connected: ConnectedProvider[];
  loading: boolean;
  error: boolean;
}) {
  if (loading) {
    return <p className="creator-account__status">Checking streaming connections…</p>;
  }
  if (error) {
    return <p className="creator-account__status">Streaming connection status is unavailable.</p>;
  }
  if (connected.length === 0) {
    return (
      <p className="creator-account__status">
        No streaming platforms connected yet. Open Connections from the account menu to link Twitch,
        Kick, or YouTube.
      </p>
    );
  }

  return (
    <ul className="creator-account__providers" aria-label="Connected platforms">
      {connected.map((provider) => (
        <li
          key={provider.id}
          className={'creator-account__badge creator-account__badge--' + provider.id}
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
            {PROVIDER_ICONS[provider.id]}
          </svg>
          <span>Connected via {provider.label}</span>
        </li>
      ))}
    </ul>
  );
}

function ProfileEditLinks({ connected }: { connected: ConnectedProvider[] }) {
  if (connected.length === 0) return null;

  return (
    <nav className="creator-account__edits" aria-label="Edit profile on streaming platforms">
      {connected.map((provider, index) => (
        <span key={provider.id} className="creator-account__edit">
          {index > 0 ? <span className="creator-account__edit-sep" aria-hidden="true" /> : null}
          <a href={provider.editUrl} target="_blank" rel="noreferrer">
            Edit on {provider.label}
          </a>
        </span>
      ))}
    </nav>
  );
}

export function AccountSettings({
  displayName,
  session,
  scope,
}: {
  displayName: SessionProfile['displayName'];
  session: CreatorSession;
  scope: CreatorSnapshot['scope'];
}) {
  const name = displayName?.trim() || 'Creator';
  const handle = handleFromName(displayName);
  const { query, connected } = useConnectedProviders(session, scope);
  const loading = query.isFetching && !query.data;
  const error = query.isError;
  const showEdits = !loading && !error && connected.length > 0;

  return (
    <div className="creator-account">
      <section className="creator-account__card" aria-labelledby="creator-profile-name">
        {showEdits ? <ProfileEditLinks connected={connected} /> : null}
        <div className="creator-account__avatar" aria-hidden="true">
          <UserRound size={42} strokeWidth={2} />
        </div>
        <h2 id="creator-profile-name" className="creator-account__name">
          {name}
        </h2>
        <p className="creator-account__handle">{handle}</p>

        <ProviderBadges connected={connected} loading={loading} error={error} />

        <dl className="creator-account__facts">
          <div>
            <dt>Display name</dt>
            <dd>{name}</dd>
          </div>
          <div>
            <dt>Handle</dt>
            <dd>{handle}</dd>
          </div>
        </dl>

        {!showEdits && !loading ? (
          <p className="creator-account__sync">
            Profile details come from your connected streaming accounts.
          </p>
        ) : null}
      </section>
    </div>
  );
}
