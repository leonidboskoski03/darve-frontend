import { useState, type CSSProperties, type ReactNode, type Ref } from 'react';
import { ArrowRight, Check, Crown, Lightbulb, Users } from 'lucide-react';
import { Button } from '@/design-system/button';
import { ContentState } from '@/design-system/content-state';
import { SegmentedControl } from '@/design-system/segmented-control';
import type { Suggestion } from '@/services/suggestions/index';
import './pick-board.css';

type ReviewFilter = 'all' | 'recommended' | 'pinned' | 'dismissed';

const filters = [
  { value: 'all', label: 'All' },
  { value: 'recommended', label: 'Recommended' },
  { value: 'pinned', label: 'Pinned' },
  { value: 'dismissed', label: 'Dismissed' },
] as const;

const supporters = (item: Suggestion) => {
  const count = item.authors.length;
  return `${count} ${count === 1 ? 'viewer' : 'viewers'}`;
};

/** One line on why Darve ranked it; the server's own wording, never made up here. */
const reasonOf = (item: Suggestion) =>
  item.reasonDetails?.reason ?? item.creativityExplanation ?? item.description ?? null;

/**
 * Dashboard pick screen: the top ideas as big cards, the rest in a scrolling list. Clicking an
 * idea selects it; the bar at the bottom opens the challenge setup for the selected idea.
 */
export function PickBoard({
  headingRef,
  ideas,
  total,
  recommended,
  filter,
  onFilter,
  locked,
  roundAccepted,
  notices,
  tools,
  onAccept,
  onView,
  more,
}: {
  headingRef: Ref<HTMLHeadingElement>;
  /** Already filtered and ordered: pinned first, dismissed last. */
  ideas: Suggestion[];
  total: number;
  recommended: number;
  filter: ReviewFilter;
  onFilter: (value: ReviewFilter) => void;
  /** Requests in flight or a dialog open: selection stays, actions wait. */
  locked: boolean;
  roundAccepted: boolean;
  notices: ReactNode;
  tools: (item: Suggestion) => ReactNode;
  onAccept: (item: Suggestion) => void;
  onView: (item: Suggestion) => void;
  /** Load-more and the "needs your call" ideas, under the list. */
  more: ReactNode;
}) {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const podium =
    filter === 'all' || filter === 'recommended'
      ? ideas.filter((item) => !item.dismissed).slice(0, 3)
      : [];
  const rest = ideas.filter((item) => !podium.includes(item));
  const chosen = ideas.find((item) => item.id === chosenId && !item.dismissed) ?? null;
  const accepted = ideas.find((item) => item.selectedChallengeId !== null) ?? null;

  const choose = (item: Suggestion) => (
    <button
      type="button"
      className="pick-select"
      aria-pressed={chosen?.id === item.id}
      aria-label={`Choose idea ${item.rank}`}
      disabled={item.dismissed || (roundAccepted && !item.selectedChallengeId)}
      onClick={() => setChosenId((current) => (current === item.id ? null : item.id))}
    />
  );
  const badge = (item: Suggestion, card = false) =>
    item.selectedChallengeId ? (
      <span className="pick-tag pick-tag--done">
        <Check size={12} aria-hidden="true" />
        Accepted
      </span>
    ) : item.pinned ? (
      <span className="pick-tag">Pinned</span>
    ) : item.isRecommended && !card ? (
      <span className="pick-tag pick-tag--brand">Recommended</span>
    ) : null;

  return (
    <div className="pick" data-chosen={chosen ? '' : undefined}>
      <header className="pick__head">
        <span className="pick__done">
          <Check size={14} aria-hidden="true" />
          Collection ended
        </span>
        <h2 ref={headingRef} tabIndex={-1}>
          {roundAccepted ? 'Challenge picked' : 'Pick your challenge'}
        </h2>
        <p>
          {total} {total === 1 ? 'idea' : 'ideas'} · {recommended} recommended by Darve
        </p>
      </header>
      {notices}
      {podium.length ? (
        <ol className="pick__podium" aria-label="Top ideas">
          {podium.map((item, index) => (
            <li
              key={item.id}
              className="pick-card"
              data-top={index === 0 ? '' : undefined}
              data-chosen={chosen?.id === item.id ? '' : undefined}
              style={{ '--i': index } as CSSProperties}
            >
              <article aria-label={`Idea ${item.rank}`}>
                {choose(item)}
                <div className="pick-card__top">
                  <span className="pick-card__rank">
                    {index === 0 ? <Crown size={14} aria-hidden="true" /> : null}#{item.rank}
                  </span>
                  {badge(item, true)}
                  <span className="pick-card__tools">{tools(item)}</span>
                </div>
                <h3 className="pick-card__text">{item.text}</h3>
                {reasonOf(item) ? <p className="pick-card__why">{reasonOf(item)}</p> : null}
                <p className="pick-card__meta">
                  <Users size={14} aria-hidden="true" />
                  {supporters(item)}
                </p>
                <span className="pick-card__check" aria-hidden="true">
                  <Check size={16} strokeWidth={3} />
                </span>
              </article>
            </li>
          ))}
        </ol>
      ) : null}
      <section className="pick__more" aria-labelledby="pick-more-title">
        <div className="pick__more-head">
          <h3 id="pick-more-title">
            {podium.length ? 'More ideas' : 'Ideas'} <span>{rest.length}</span>
          </h3>
          <SegmentedControl
            label="Show ideas"
            options={filters}
            value={filter}
            onChange={onFilter}
          />
        </div>
        <div className="pick__list">
          {rest.length === 0 && !podium.length ? (
            <ContentState kind="empty" title="No ideas here" icon={Lightbulb} compact>
              Try another filter.
            </ContentState>
          ) : (
            rest.map((item, index) => (
              <article
                key={item.id}
                aria-label={`Idea ${item.rank}`}
                className="pick-row"
                data-chosen={chosen?.id === item.id ? '' : undefined}
                data-dismissed={item.dismissed ? '' : undefined}
                style={{ '--i': Math.min(index, 8) } as CSSProperties}
              >
                {choose(item)}
                <span className="pick-row__rank">#{item.rank}</span>
                <span className="pick-row__text">{item.text}</span>
                {badge(item)}
                <span className="pick-row__meta">
                  <Users size={13} aria-hidden="true" />
                  {item.authors.length}
                </span>
                <span className="pick-card__tools">{tools(item)}</span>
              </article>
            ))
          )}
          {more}
        </div>
      </section>
      <div className="pick-dock" aria-live="polite">
        {accepted ? (
          <>
            <span className="pick-dock__idea">
              <small>Accepted · idea #{accepted.rank}</small>
              <strong>{accepted.text}</strong>
            </span>
            <Button tone="secondary" onClick={() => onView(accepted)}>
              View challenge
            </Button>
          </>
        ) : chosen ? (
          <>
            <span className="pick-dock__idea">
              <small>Idea #{chosen.rank} selected</small>
              <strong>{chosen.text}</strong>
            </span>
            <Button disabled={locked || roundAccepted} onClick={() => onAccept(chosen)}>
              Set up challenge
              <ArrowRight size={16} aria-hidden="true" />
            </Button>
          </>
        ) : (
          <span className="pick-dock__hint">Click an idea to choose it</span>
        )}
      </div>
    </div>
  );
}
