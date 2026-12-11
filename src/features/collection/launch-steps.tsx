import type { ReactNode } from 'react';
import { Check, TriangleAlert } from 'lucide-react';

export type LaunchStepState = 'done' | 'active' | 'waiting' | 'blocked' | 'pending';
export type LaunchStep = {
  id: string;
  label: string;
  state: LaunchStepState;
  /** Short live detail under the label: what Darve is doing or found. */
  detail?: ReactNode;
  /** Controls the streamer needs at this step (a choice, a link, a retry). */
  action?: ReactNode;
};

/** Three dots that fill in turn: says "working" without changing the line's width. */
export function WorkingDots() {
  return (
    <span className="working-dots" aria-hidden="true">
      <span>.</span>
      <span>.</span>
      <span>.</span>
    </span>
  );
}

/**
 * Checklist for starting a collection: a tick once the server confirmed a step, a lit step with
 * moving dots while Darve works on it, an amber step when the streamer has to act.
 */
export function LaunchSteps({
  title,
  lead,
  steps,
  bar,
}: {
  title: string;
  lead: ReactNode;
  steps: LaunchStep[];
  /** Corner controls above the steps: back on the left, settings on the right. */
  bar?: ReactNode;
}) {
  const done = steps.filter((step) => step.state === 'done').length;
  const blocked = steps.some((step) => step.state === 'blocked');
  return (
    <>
      {bar ? <div className="focus__bar">{bar}</div> : null}
      <div className="launch" data-blocked={blocked || undefined}>
        <div className="launch__beacon" aria-hidden="true">
          <span className="launch__wave" />
          <span className="launch__wave" />
          <span className="launch__wave" />
          <span className="launch__core">
            <svg viewBox="0 0 24 24">
              <path d="M4.9 19.1a10 10 0 0 1 0-14.2M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M19.1 4.9a10 10 0 0 1 0 14.2" />
              <circle cx="12" cy="12" r="2" />
            </svg>
          </span>
        </div>
        <h2 className="launch__title">{title}</h2>
        <p className="launch__lead" role="status" aria-live="polite">
          {lead}
        </p>
        <div
          className="launch__progress"
          role="progressbar"
          aria-label="Start progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={done}
        >
          <span style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <ol className="launch__steps">
          {steps.map((step) => (
            <li key={step.id} className="launch-step" data-state={step.state}>
              <span className="launch-step__icon" aria-hidden="true">
                {step.state === 'done' ? (
                  <Check size={15} strokeWidth={3} />
                ) : step.state === 'blocked' ? (
                  <TriangleAlert size={15} />
                ) : (
                  <span className="launch-step__dot" />
                )}
              </span>
              <span className="launch-step__body">
                <span className="launch-step__label">
                  {step.label}
                  <span className="sr-only">
                    {
                      {
                        done: ' – done',
                        active: ' – in progress',
                        waiting: ' – waiting',
                        blocked: ' – needs you',
                        pending: '',
                      }[step.state]
                    }
                  </span>
                </span>
                {step.detail && step.state !== 'pending' ? (
                  <span className="launch-step__detail">
                    {step.detail}
                    {step.state === 'active' || step.state === 'waiting' ? <WorkingDots /> : null}
                  </span>
                ) : null}
                {step.action && step.state !== 'pending' ? (
                  <span className="launch-step__action">{step.action}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}
