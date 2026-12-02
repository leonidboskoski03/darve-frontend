import type { ReactNode } from 'react';
import { UserRound } from 'lucide-react';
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
  /** Composed in routes/ from reporting analytics. */
  activity?: ReactNode;
}) {
  const name = displayName?.trim() || 'Creator';
  const handle = handleFromName(displayName);

  return (
    <div className="creator-account">
      <div className="creator-account__shell">
        <section className="creator-account__profile" aria-labelledby="creator-profile-name">
          <div className="creator-account__avatar" aria-hidden="true">
            <UserRound size={22} strokeWidth={2} />
          </div>
          <div className="creator-account__identity">
            <h2 id="creator-profile-name" className="creator-account__name">
              {name}
            </h2>
            <p className="creator-account__handle">{handle}</p>
          </div>
        </section>

        {activity ? <div className="creator-account__activity">{activity}</div> : null}
      </div>
    </div>
  );
}
