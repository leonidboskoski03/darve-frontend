import { useState } from 'react';
import { moneyDisplay } from '@/design-system/money-display';
import { ProviderMark } from '@/design-system/provider-mark';
import './reporting.css';

export type ChallengeDonor = {
  id: string;
  displayName: string;
  provider: 'twitch' | 'youtube' | 'kick';
  amountMinor: string;
  currency: string;
  donatedAtLabel: string;
};

const PAGE_SIZE = 10;

function DonorsPager({
  page,
  pageCount,
  onPage,
}: {
  page: number;
  pageCount: number;
  onPage: (next: number) => void;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav className="challenges-board__pager" aria-label="Donor pages">
      <button
        type="button"
        className="challenges-board__pager-btn"
        disabled={page <= 0}
        onClick={() => onPage(page - 1)}
      >
        Prev
      </button>
      <ol className="challenges-board__pager-pages">
        {Array.from({ length: pageCount }, (_, index) => (
          <li key={index}>
            <button
              type="button"
              className={'challenges-board__pager-page' + (index === page ? ' is-active' : '')}
              aria-current={index === page ? 'page' : undefined}
              onClick={() => onPage(index)}
            >
              {index + 1}
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="challenges-board__pager-btn"
        disabled={page >= pageCount - 1}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}

export function ChallengeDonors({
  donors,
  goalReached = false,
}: {
  donors: ChallengeDonor[];
  goalReached?: boolean;
}) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(donors.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const visible = donors.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  return (
    <section className="challenges-board challenge-donors" aria-labelledby="challenge-donors-title">
      <div className="challenge-donors__head">
        <div className="challenges-board__title">
          <h2 id="challenge-donors-title">Recent Activity</h2>
          <span className="challenges-board__badge" aria-label={`${donors.length} supporters`}>
            {donors.length}
          </span>
        </div>
        <p className="challenge-donors__lede">
          {goalReached
            ? 'Goal hit — thank the people who funded this challenge.'
            : 'Say hi and thank people as they tip this challenge.'}
        </p>
      </div>

      <div className="challenges-board__panel challenge-donors__panel">
        {donors.length === 0 ? (
          <div className="challenges-board__empty">
            <p className="challenges-board__empty-title">No tips yet</p>
            <p className="challenges-board__empty-lede">
              Supporters show up here so you can thank them on stream.
            </p>
          </div>
        ) : (
          <>
            <ol className="challenge-donors__list">
              {visible.map((donor, index) => {
                const absolute = safePage * PAGE_SIZE + index;
                const amount = moneyDisplay(donor.amountMinor, donor.currency);
                return (
                  <li key={donor.id} className="challenge-donors__row">
                    <span className="challenge-donors__num" aria-hidden="true">
                      {absolute + 1}
                    </span>
                    <span className="challenge-donors__copy">
                      <strong>{donor.displayName}</strong>
                      <span className="challenge-donors__meta">
                        <ProviderMark provider={donor.provider} size={14} />
                        <span>{donor.donatedAtLabel}</span>
                      </span>
                    </span>
                    <span className="challenge-donors__amount" aria-label={`Tipped ${amount}`}>
                      {amount}
                    </span>
                  </li>
                );
              })}
            </ol>
            <DonorsPager page={safePage} pageCount={pageCount} onPage={setPage} />
          </>
        )}
      </div>
    </section>
  );
}
