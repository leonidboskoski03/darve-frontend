import type { ReactNode } from 'react';
import { Play, Square } from 'lucide-react';
import { Button } from '@/design-system/button';

/** Right-rail launch card: idle Start CTA, or live circular countdown. */
export function CollectionLaunchPanel({
  mode,
  canStart = false,
  busy = false,
  onStart,
  preparing = false,
  remaining = null,
  duration = 60,
  canStop = false,
  onStop,
  note,
}: {
  mode: 'idle' | 'live';
  canStart?: boolean;
  busy?: boolean;
  onStart?: () => void;
  preparing?: boolean;
  remaining?: number | null;
  duration?: number;
  canStop?: boolean;
  onStop?: () => void;
  note?: ReactNode;
}) {
  const total = Math.max(1, duration);
  const left = preparing ? total : Math.max(0, remaining ?? total);
  /* Remaining fraction — full brand ring at start, empties as time runs out. */
  const remainingRatio = preparing ? 1 : Math.max(0, Math.min(1, left / total));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - remainingRatio);

  return (
    <section className="collection-launch" aria-labelledby="collection-launch-title">
      <h2 id="collection-launch-title" className="sr-only">
        {mode === 'live' ? 'Live collection' : 'Start collection'}
      </h2>

      {mode === 'idle' ? (
        <div className="collection-launch__idle">
          <Button
            className="collection-start darve-cta collection-launch__start"
            busy={busy}
            disabled={!canStart || busy}
            onClick={onStart}
          >
            <span className="collection-launch__start-stack">
              <Play size={36} aria-hidden="true" />
              <span className="collection-launch__start-label">Start collection</span>
            </span>
          </Button>
          {note}
        </div>
      ) : (
        <div className="collection-launch__live">
          <div
            className="collection-launch__ring"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={preparing ? total : (remaining ?? 0)}
            aria-label="Collection time remaining"
          >
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle className="collection-launch__ring-track" cx="60" cy="60" r={radius} />
              <circle
                className="collection-launch__ring-value"
                cx="60"
                cy="60"
                r={radius}
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <div className="collection-launch__ring-label">
              <strong aria-live="polite">
                {preparing ? `${total}` : remaining === null ? `${left}` : `${remaining}`}
              </strong>
              <span>
                {preparing
                  ? 'Getting ready'
                  : remaining === 0 || left === 0
                    ? 'Ending'
                    : 'sec left'}
              </span>
            </div>
          </div>
          <Button
            className="collection-launch__stop"
            tone="danger"
            disabled={!canStop}
            onClick={onStop}
          >
            <Square size={16} aria-hidden="true" />
            {preparing ? 'Cancel' : 'Stop early'}
          </Button>
        </div>
      )}
    </section>
  );
}
