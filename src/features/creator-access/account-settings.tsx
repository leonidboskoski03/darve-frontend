import type { ReactNode } from 'react';
import { UserRound } from 'lucide-react';
import { ActionLink } from '@/design-system/action-link';
import type { SessionProfile } from '@/services/contracts/index';
import './account-settings.css';

function handleFromName(name: string | null | undefined) {
  const base =
    name
      ?.trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '') ?? '';
  return base ? `@${base}` : '@creator';
}

export function AccountSettings({
  displayName,
  activity,
}: {
  displayName: SessionProfile['displayName'];
  /** Composed in routes/ from reporting (Analytics · All time). */
  activity?: ReactNode;
}) {
  const name = displayName?.trim() || 'Creator';
  const handle = handleFromName(displayName);

  return (
    <div className="creator-account">
      <section className="creator-account__card" aria-labelledby="creator-profile-name">
        <ActionLink tone="primary" className="creator-account__platforms" href="/integrations">
          Manage connections
        </ActionLink>
        <div className="creator-account__avatar" aria-hidden="true">
          <UserRound size={42} strokeWidth={2} />
        </div>
        <h2 id="creator-profile-name" className="creator-account__name">
          {name}
        </h2>
        <p className="creator-account__handle">{handle}</p>
      </section>

      {activity ? <div className="creator-account__activity">{activity}</div> : null}
    </div>
  );
}
