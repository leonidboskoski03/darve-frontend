import { useMemo, useSyncExternalStore } from 'react';
import '@fontsource/syne/latin-400.css';
import '@fontsource/syne/latin-500.css';
import '@fontsource/syne/latin-600.css';
import '@fontsource/syne/latin-700.css';
import { consumerMoney } from '@/services/contracts/index';
import { qrMatrix, type OverlayReader } from '@/services/overlay/index';
import { resolveOverlayTemplate } from '@/entities/overlay-template/index';
import './display.css';
import './compact.css';
import './immersive.css';
import { LazyOverlayScene } from '@/motion/lazy-overlay-scene';
import { isImmersiveVariant } from '@/motion/immersive-variants';

const phases: Record<string, string> = {
  preparing: 'Preparing collection',
  collecting: 'Viewer ideas are open',
  collection_closed: 'Collection closed',
  analysis_running: 'Reviewing viewer ideas',
  analysis_queued: 'Ideas waiting for review',
  analysis_failed: 'Idea review unavailable',
  choosing: 'Creator is choosing a challenge',
  failed: 'Collection unavailable',
};
function time(seconds: number | null) {
  return seconds === null
    ? null
    : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function raisedDurationLabel(
  startedAt: string | null | undefined,
  reachedAt: string | null | undefined,
) {
  if (!startedAt || !reachedAt) return null;
  const ms = Date.parse(reachedAt) - Date.parse(startedAt);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const total = Math.round(ms / 1000);
  if (total < 60) return `${total}s`;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return seconds > 0 ? `${hours}h ${minutes}m` : `${hours}h ${minutes}m`;
  return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
}
/** Optional design/product highlights — absent until the overlay contract exposes them. */
function readDonors(presentation: unknown): { latest: string | null; top: string | null } | null {
  if (!presentation || typeof presentation !== 'object' || !('donors' in presentation)) return null;
  const donors = (presentation as { donors?: unknown }).donors;
  if (!donors || typeof donors !== 'object') return null;
  const latest = 'latest' in donors ? donors.latest : null;
  const top = 'top' in donors ? donors.top : null;
  return {
    latest: typeof latest === 'string' && latest.trim() ? latest.trim() : null,
    top: typeof top === 'string' && top.trim() ? top.trim() : null,
  };
}
function BrandLockup({ className = '' }: { className?: string }) {
  return (
    <div className={`obs-brand-lockup${className ? ` ${className}` : ''}`} aria-hidden="true">
      <span className="obs-brand-mark" />
      <span className="obs-brand-name">DARVE</span>
    </div>
  );
}
function Qr({ payload }: { payload: string }) {
  const qr = useMemo(() => qrMatrix(payload), [payload]);
  return qr ? (
    <aside className="obs-qr">
      <BrandLockup className="obs-brand-lockup--qr" />
      <svg
        role="img"
        aria-label="Scan to view this challenge"
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        shapeRendering="crispEdges"
      >
        <rect width={qr.size} height={qr.size} fill="white" />
        <path d={qr.path} fill="#000" />
      </svg>
      <span>Scan for challenge</span>
    </aside>
  ) : null;
}
export function OverlayDisplay({ reader }: { reader: OverlayReader }) {
  const value = useSyncExternalStore(reader.subscribe, reader.getSnapshot);
  const frame = value.snapshot,
    presentation = value.presentation;
  if (!frame || !presentation?.fresh || !('template' in frame.preferences))
    return <div data-obs-phase={value.phase} />;
  const template = resolveOverlayTemplate(frame.preferences.template);
  if (!template) return <div data-obs-phase="unsupported-template" />;
  const challenge = frame.challenge,
    state = frame.presentationState;
  if (
    state === 'idle' ||
    ['restricted', 'accepted_unavailable'].includes(state) ||
    (challenge && challenge.contentAvailability !== 'available')
  )
    return <div data-obs-phase={state} />;
  const styles = frame.preferences.styles;
  const declared = challenge?.performance.state === 'declared_complete';
  const status = declared
    ? 'Streamer declared complete'
    : challenge?.funding.state === 'funded'
      ? 'Goal reached'
      : challenge?.funding.state === 'unsuccessful'
        ? 'Funding closed'
        : state === 'accepted_closed'
          ? 'Contribution window closed'
          : challenge
            ? 'DARVE CHALLENGE:'
            : (phases[state] ?? 'Collection unavailable');
  const seconds = challenge ? presentation.fundingSeconds : presentation.collectionSeconds;
  const goal = challenge ? BigInt(challenge.terms.goal.amountMinor) : 1n;
  const eligible = challenge ? BigInt(challenge.funding.eligibleGross) : 0n;
  const progress = Number(((eligible < goal ? eligible : goal) * 10000n) / goal) / 100;
  const money = (amount: string) => {
    if (!challenge) return '';
    const currency = challenge.terms.goal.currency;
    const decimal = consumerMoney(amount, currency).decimal;
    return decimal === null ? `${amount} minor units · ${currency}` : `${decimal} ${currency}`;
  };
  const payload =
    !declared &&
    challenge?.funding.state === 'pending' &&
    challenge.contributionUrl === presentation.qrPayload
      ? presentation.qrPayload
      : null;
  const donors = challenge ? readDonors(presentation) : null;
  const celebrateMode =
    challenge && challenge.funding.state === 'funded' ? (declared ? 'complete' : 'goal') : null;
  const raisedIn = challenge
    ? raisedDurationLabel(challenge.acceptedAt, challenge.funding.goalReachedAt)
    : null;
  return (
    <div
      className="obs-stage"
      data-obs-phase={state}
      data-template={template.variant}
      data-funding={challenge?.funding.state}
      data-performance={challenge?.performance.state}
      data-position={styles.position}
      style={
        {
          '--obs-scale': styles.scale,
          '--obs-opacity': styles.opacity,
          '--obs-x': `${styles.marginX}px`,
          '--obs-y': `${styles.marginY}px`,
        } as React.CSSProperties
      }
    >
      <article className="obs-card" aria-label="Darve broadcast challenge">
        {isImmersiveVariant(template.variant) && (
          <LazyOverlayScene
            variant={template.variant}
            progress={progress / 100}
            funded={challenge?.funding.state === 'funded'}
            complete={declared}
            pulseKey={challenge?.funding.eligibleGross ?? 'none'}
          />
        )}
        {celebrateMode && challenge ? (
          <div className={`obs-celebrate obs-celebrate--${celebrateMode}`}>
            <BrandLockup className="obs-brand-lockup--hero" />
            {celebrateMode === 'complete' && (
              <p className="obs-celebrate-beat">Streamer finished</p>
            )}
            <h1 className="obs-celebrate-title">
              {celebrateMode === 'complete' ? 'Challenge completed' : 'Goal reached'}
            </h1>
            <p className="obs-celebrate-amount">
              {money(challenge.funding.eligibleGross)} raised
              {raisedIn ? <span className="obs-celebrate-duration"> · in {raisedIn}</span> : null}
            </p>
            <div className="obs-celebrate-meta obs-celebrate-meta--stats">
              <div className="obs-celebrate-meta__item">
                <span>Ideas from</span>
                <strong>
                  {challenge.authors.map((a) => a.displayName ?? 'Anonymous viewer').join(', ') ||
                    'Viewer ideas'}
                </strong>
              </div>
              {donors?.latest && (
                <div className="obs-celebrate-meta__item">
                  <span>Latest donator</span>
                  <strong>{donors.latest}</strong>
                </div>
              )}
              {donors?.top && (
                <div className="obs-celebrate-meta__item">
                  <span>Top donator</span>
                  <strong>{donors.top}</strong>
                </div>
              )}
            </div>
            <p className="obs-celebrate-challenge">{challenge.terms.text}</p>
          </div>
        ) : (
          <>
            <div className="obs-main">
              <div className="obs-header">
                {payload ? (
                  <strong className="obs-status obs-status--lead">{status}</strong>
                ) : (
                  <BrandLockup />
                )}
                {!declared && seconds !== null && (
                  <span
                    className="obs-time"
                    aria-label={
                      challenge ? 'Contribution time remaining' : 'Collection time remaining'
                    }
                  >
                    {time(seconds)}
                  </span>
                )}
              </div>
              {!payload && (
                <div className="obs-top">
                  <strong className="obs-status">{status}</strong>
                </div>
              )}
              <h1>
                {challenge?.terms.text ??
                  (state === 'collecting' ? 'What should we do next?' : status)}
              </h1>
              {challenge ? (
                <>
                  <div
                    className={`obs-bottom${donors && (donors.latest || donors.top) ? ' obs-bottom--donors' : ''}`}
                  >
                    <div className="obs-credits">
                      <span>Ideas from</span>
                      <p>
                        {challenge.authors
                          .map((a) => a.displayName ?? 'Anonymous viewer')
                          .join(', ') || 'Viewer ideas'}
                      </p>
                    </div>
                    {donors && (donors.latest || donors.top) && (
                      <div className="obs-donors">
                        {donors.latest && (
                          <div className="obs-donor obs-donor--latest">
                            <span className="obs-donor__label">Latest donator</span>
                            <strong className="obs-donor__name">{donors.latest}</strong>
                          </div>
                        )}
                        {donors.top && (
                          <div className="obs-donor obs-donor--top">
                            <span className="obs-donor__label">Top donator</span>
                            <strong className="obs-donor__name">{donors.top}</strong>
                          </div>
                        )}
                      </div>
                    )}
                    <div className="obs-funding">
                      <div>
                        <strong>{money(challenge.funding.eligibleGross)}</strong>
                        <span>of {money(challenge.terms.goal.amountMinor)}</span>
                      </div>
                      <div
                        className="obs-progress"
                        role="progressbar"
                        aria-label="Deadline-eligible contributions"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progress}
                      >
                        <span style={{ width: `${progress}%` }}>
                          <i
                            key={challenge.funding.eligibleGross}
                            className="obs-progress-pulse"
                            aria-hidden="true"
                          />
                        </span>
                      </div>
                      <span>Deadline-eligible contributions</span>
                    </div>
                  </div>
                  {(challenge.funding.unclassifiedGross !== '0' ||
                    challenge.funding.financialReviewRequired) && (
                    <p className="obs-review">
                      Some verified contributions await timing or financial review.
                    </p>
                  )}
                </>
              ) : (
                <p className="obs-subtitle">
                  {state === 'collecting'
                    ? 'Submit your ideas in stream chat.'
                    : 'The next challenge will appear here when selected.'}
                </p>
              )}
            </div>
            {payload && <Qr key={payload} payload={payload} />}
          </>
        )}
      </article>
    </div>
  );
}
