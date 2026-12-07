import { ContentState } from '@/design-system/content-state';
import { History as HistoryIcon } from 'lucide-react';
import { Button } from '@/design-system/button';
import { coinAmount, coinTime } from '@/services/coins/index';
import { StaffCoinError } from '@/services/staff-coins/index';
import { missions, missionNames, staffCoinMessage } from './model';
type HistoryRow = {
  revision: number;
  createdAt: string;
  amount?: string;
  delta?: string;
  balance?: string;
  reason?: string;
  actorName?: string | null;
  actorRole?: keyof typeof actorRoles;
  active?: boolean;
  kind?: string;
  rewards?: Record<string, string>;
};
const actorRoles = {
  OWNER_ADMIN: 'Owner/Admin',
  SUPPORT: 'Support',
  SYSTEM: 'System',
  CREATOR: 'Creator',
};
export function History({
  items,
  next,
  first,
  advance,
  disabled,
}: {
  items: HistoryRow[];
  next: string | null;
  first: () => void;
  advance: (cursor: string) => void;
  disabled: boolean;
}) {
  return (
    <section aria-labelledby="coin-history-title">
      <h2 id="coin-history-title">Recorded history</h2>
      <ol className="staff-coins-history">
        {items.map((row) => (
          <li key={row.revision}>
            <strong>Revision {row.revision}</strong> ·{' '}
            <time dateTime={row.createdAt}>{coinTime(row.createdAt)}</time>
            {row.amount !== undefined && row.delta === undefined ? (
              <p>Price: {coinAmount(row.amount)} coins</p>
            ) : null}
            {row.delta !== undefined ? (
              <p>
                <strong>
                  {coinAmount(row.amount ?? row.delta, true)}{' '}
                  {['1', '-1'].includes(row.amount ?? row.delta) ? 'coin' : 'coins'}
                </strong>
                {row.reason ? ' · ' + row.reason : null}
                {row.actorName || row.actorRole
                  ? ' · by ' + (row.actorName || (row.actorRole ? actorRoles[row.actorRole] : ''))
                  : null}
              </p>
            ) : null}
            {row.balance !== undefined ? <p>Balance: {coinAmount(row.balance)}</p> : null}
            {row.active !== undefined ? (
              <p>Future earning {row.active ? 'enabled' : 'disabled'}</p>
            ) : null}
            {row.rewards ? (
              <dl>
                {missions.map((id) => (
                  <div key={id}>
                    <dt>{missionNames[id]}</dt>
                    <dd>{coinAmount(row.rewards![id]!)} coins</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        ))}
      </ol>
      {!items.length ? (
        <ContentState kind="empty" title="No changes yet" icon={HistoryIcon} compact>
          Recorded coin changes appear here.
        </ContentState>
      ) : null}
      <div className="staff-coins-actions">
        <Button tone="quiet" disabled={disabled} onClick={first}>
          Reload first history page
        </Button>
        <Button
          tone="secondary"
          disabled={disabled || !next}
          onClick={() => {
            if (next) advance(next);
          }}
        >
          Next history page
        </Button>
      </div>
    </section>
  );
}
export function ReadFailure({
  error,
  first,
  refresh,
  historyCursor,
}: {
  error: unknown;
  first: () => void;
  refresh: () => void;
  historyCursor: boolean;
}) {
  return (
    <section>
      <p role="alert">
        {historyCursor &&
        error instanceof StaffCoinError &&
        error.problem.status === 400 &&
        error.problem.code === 'INVALID_INPUT'
          ? 'This history page cannot be verified. Its cursor may have expired. Reload the first page.'
          : staffCoinMessage(error)}
      </p>
      <div className="staff-coins-actions">
        <Button tone="secondary" onClick={refresh}>
          Retry coin read
        </Button>
        <Button tone="quiet" onClick={first}>
          Reload first history page
        </Button>
      </div>
    </section>
  );
}
