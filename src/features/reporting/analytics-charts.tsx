import { useId, useState } from 'react';
export type ColumnPoint = {
  key: string;
  /** Short axis label, e.g. "Dec 3". */
  label: string;
  /** Tooltip heading, e.g. "Thu, Dec 3". */
  title: string;
  value: number;
  /** Formatted value for the tooltip and table. */
  display: string;
  /** Optional second line in the tooltip only. */
  note?: string | undefined;
};

/** Up to four clean tick values from 0 to a rounded maximum. */
function ticks(max: number) {
  if (max <= 0) return [0, 1];
  const raw = max / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let value = 0; value <= top + step / 2; value += step) out.push(value);
  return out;
}

/** Which axis labels to print so they never crowd: first, last and a few evenly between. */
function shownLabels(count: number) {
  const every = Math.max(1, Math.ceil(count / 5));
  const keep: number[] = [];
  for (let index = 0; index < count; index += every) keep.push(index);
  // Always label the last bucket; drop the one before it if the two would touch.
  if (keep.at(-1) !== count - 1) {
    if (count - 1 - keep.at(-1)! < every * 0.75) keep.pop();
    keep.push(count - 1);
  }
  return new Set(keep);
}

/**
 * One series of columns over time: thin bars from a shared baseline, recessive grid,
 * a tooltip per bar and a table view for screen readers.
 */
export function ColumnChart({
  points,
  tickLabel,
  caption,
  valueHeader,
}: {
  points: ColumnPoint[];
  tickLabel: (value: number) => string;
  /** Names the chart for assistive tech and the table view. */
  caption: string;
  valueHeader: string;
}) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const scale = ticks(Math.max(0, ...points.map((point) => point.value)));
  const top = scale.at(-1)!;
  const labels = shownLabels(points.length);
  const empty = points.every((point) => point.value === 0);
  const hovered = active === null ? null : points[active];
  return (
    <figure className="an-chart" aria-labelledby={id}>
      <div
        className="an-chart__plot"
        aria-hidden="true"
        style={{ ['--n' as string]: points.length }}
        onMouseLeave={() => setActive(null)}
      >
        <div className="an-chart__grid">
          {[...scale].reverse().map((value) => (
            <div key={value} className="an-chart__tick">
              <span>{tickLabel(value)}</span>
            </div>
          ))}
        </div>
        <div className="an-chart__bars">
          {points.map((point, index) => (
            <div
              key={point.key}
              className="an-chart__slot"
              data-active={active === index || undefined}
              onMouseEnter={() => setActive(index)}
            >
              <span
                className="an-chart__bar"
                style={{ height: `${(point.value / top) * 100}%` }}
                data-zero={point.value === 0 || undefined}
              />
            </div>
          ))}
          {hovered ? (
            <div
              className="an-chart__tip"
              style={{
                left: `${((active! + 0.5) / points.length) * 100}%`,
                bottom: `${Math.min(92, (hovered.value / top) * 100)}%`,
              }}
              data-edge={
                active! < points.length * 0.15
                  ? 'start'
                  : active! > points.length * 0.85
                    ? 'end'
                    : undefined
              }
            >
              <strong>{hovered.display}</strong>
              <span>{hovered.title}</span>
              {hovered.note ? <span>{hovered.note}</span> : null}
            </div>
          ) : null}
          {empty ? <p className="an-chart__empty">Nothing in this period yet</p> : null}
        </div>
        <div className="an-chart__axis">
          {points.map((point, index) => (
            <span key={point.key}>{labels.has(index) ? point.label : ''}</span>
          ))}
        </div>
      </div>
      <figcaption id={id} className="an-sr">
        {caption}
      </figcaption>
      <table className="an-sr">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">{valueHeader}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.key}>
              <th scope="row">{point.title}</th>
              <td>{point.display}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

/** Accepted → funded → completed as three bars on one scale, with the share of accepted. */
export function Funnel({ steps }: { steps: { label: string; value: number; hint: string }[] }) {
  const max = Math.max(1, ...steps.map((step) => step.value));
  const base = steps[0]?.value ?? 0;
  return (
    <ol className="an-funnel">
      {steps.map((step, index) => (
        <li key={step.label} title={step.hint}>
          <span className="an-funnel__label">
            {step.label}
            {index > 0 && base > 0 ? (
              <small>{Math.round((step.value / base) * 100)}% of accepted</small>
            ) : null}
          </span>
          <span className="an-funnel__track" aria-hidden="true">
            <span style={{ width: `${(step.value / max) * 100}%` }} />
          </span>
          <strong>{step.value.toLocaleString('en')}</strong>
        </li>
      ))}
    </ol>
  );
}
