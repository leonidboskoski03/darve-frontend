import { useCallback, useEffect, useState } from 'react';
import './wizard.css';

const DEMO_OVERLAY_URL = 'https://127.0.0.1:5178/overlay/demo-preview';

const STEPS = [
  { id: 'intro', label: 'INTRODUCTION', number: '01' },
  { id: 'broadcast', label: 'BROADCAST', number: '02' },
  { id: 'payouts', label: 'PAYOUTS', number: '03' },
  { id: 'legal', label: 'LEGAL', number: '04' },
  { id: 'finished', label: 'FINISHED', number: '05' },
] as const;

function stepFromUrl() {
  if (typeof window === 'undefined') return 0;
  const raw = new URLSearchParams(window.location.search).get('step');
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(Math.max(Math.trunc(parsed), 0), STEPS.length - 1);
}

/** Presentation-only creator setup wizard for design preview. No auth or Stripe wiring. */
export function Wizard() {
  const [step, setStep] = useState(stepFromUrl);
  const [overlayDone, setOverlayDone] = useState(false);
  const [termsDone, setTermsDone] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    document.title = 'Setup wizard — Darve';
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('step') === String(step)) return;
    url.searchParams.set('step', String(step));
    window.history.replaceState(window.history.state, '', url);
  }, [step]);

  useEffect(() => {
    const onPopState = () => setStep(stepFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const current = STEPS[step]!;
  const progress = ((step + 1) / STEPS.length) * 100;

  const goNext = useCallback(() => {
    setStep((value) => Math.min(value + 1, STEPS.length - 1));
  }, []);

  const goBack = useCallback(() => {
    setStep((value) => Math.max(value - 1, 0));
  }, []);

  const continueOverlay = useCallback(() => {
    setOverlayDone(true);
    goNext();
  }, [goNext]);

  const continueTerms = useCallback(() => {
    setTermsDone(true);
    goNext();
  }, [goNext]);

  const copyOverlayUrl = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(DEMO_OVERLAY_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, []);

  return (
    <div className="wizard">
      <iframe
        className="wizard__backdrop"
        src="/dashboard?designEmbed=1"
        title=""
        aria-hidden="true"
        tabIndex={-1}
        loading="eager"
        referrerPolicy="no-referrer"
      />
      <div className="wizard__veil" aria-hidden="true" />
      <div className="wizard__card">
        <div className="wizard__progress" style={{ width: `${progress}%` }} aria-hidden="true" />
        <header className="wizard__head">
          <span className="wizard__eyebrow">{current.label}</span>
          <span className="wizard__number">
            Step {step + 1} of {STEPS.length}
          </span>
        </header>

        {step === 0 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">Welcome to Darve</h1>
            <p className="wizard__lead">
              You&apos;re already signed in with Twitch. Connect your Darve Overlay in OBS /
              Streamlabs, then connect payouts (Stripe or PayPal) so contributions can reach you
              when challenges complete.
            </p>
            <div className="wizard__note">
              Most streamers finish in about 1 minute. Your dashboard is behind this panel —
              we&apos;ll send you there when you finish.
            </div>
            <button
              type="button"
              className="wizard__btn wizard__btn--primary wizard__btn--block"
              onClick={goNext}
            >
              Begin setup
            </button>
          </section>
        ) : null}

        {step === 1 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">Overlay (OBS / Streamlabs)</h1>
            <p className="wizard__lead">
              Add Darve as a browser source in OBS / Streamlabs — same URL and steps as on your
              dashboard.
            </p>

            <div className="wizard__panel">
              <div className="wizard__panel-head">
                <strong>Copy overlay URL</strong>
                <span>Paste this URL into OBS / Streamlabs as a Browser Source.</span>
              </div>
              <div className="wizard__copy-row">
                <code>{DEMO_OVERLAY_URL}</code>
                <button
                  type="button"
                  className="wizard__copy"
                  onClick={() => {
                    void copyOverlayUrl();
                  }}
                >
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>

            <div className="wizard__panel">
              <div className="wizard__panel-head">
                <strong>OBS / Streamlabs step-by-step</strong>
                <span>Follow these steps to set up your overlay.</span>
              </div>
              <ol className="wizard__steps">
                <li>Open OBS Studio (or Streamlabs Desktop)</li>
                <li>Add a new Browser Source</li>
                <li>Paste the URL from above</li>
                <li>
                  Set dimensions: <strong>1920×1080</strong>
                </li>
                <li>Check &quot;Refresh browser when scene becomes active&quot;</li>
              </ol>
            </div>

            <div className="wizard__footer">
              <label className="wizard__check">
                <input
                  type="checkbox"
                  checked={overlayDone}
                  onChange={(event) => setOverlayDone(event.target.checked)}
                />
                <span>
                  I&apos;ve added the Darve overlay as a Browser Source in OBS / Streamlabs.
                </span>
              </label>

              <div className="wizard__actions">
                <button type="button" className="wizard__btn wizard__btn--ghost" onClick={goBack}>
                  Back
                </button>
                <button
                  type="button"
                  className="wizard__btn wizard__btn--primary"
                  onClick={continueOverlay}
                >
                  Continue
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">Connect payouts</h1>
            <p className="wizard__lead">
              Connect and verify the accounts that receive viewer contributions. Bank and wallet
              details stay with Stripe Connect or your PayPal seller account — not Darve.
            </p>
            <p className="wizard__lead">
              <strong>0% platform fee</strong> on tips and payouts through Darve; you keep the rest.
              Stripe or PayPal&apos;s own fees may apply.
            </p>
            <div className="wizard__providers">
              <button
                type="button"
                className="wizard__btn wizard__btn--primary wizard__btn--block"
                onClick={goNext}
              >
                Connect Stripe
              </button>
              <button
                type="button"
                className="wizard__btn wizard__btn--primary wizard__btn--block"
                onClick={goNext}
              >
                Connect PayPal
              </button>
            </div>
            <p className="wizard__micro">
              Design preview only — payout connect is not wired here. Leonid owns real Stripe /
              PayPal receiving setup. Either choice continues the wizard toward the dashboard.
            </p>
            <div className="wizard__actions">
              <button type="button" className="wizard__btn wizard__btn--ghost" onClick={goBack}>
                Back
              </button>
              <button type="button" className="wizard__btn wizard__btn--quiet" onClick={goNext}>
                Skip for now
              </button>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">One more step before you&apos;re ready</h1>
            <p className="wizard__lead">
              Review the Terms of Service so you know which challenges are allowed on Darve — and
              which aren&apos;t — before you go live.
            </p>
            <div className="wizard__panel">
              <p>
                <strong>Generally allowed:</strong> good-faith gameplay or performance challenges
                that fit your stream and follow Twitch and Darve rules.
              </p>
              <p>
                <strong>Not allowed:</strong> anything illegal, harmful, harassing, or that breaks
                Twitch, Stripe, or Darve policies — the full Terms spell this out.
              </p>
            </div>
            <a className="wizard__terms-link" href="/legal/terms" target="_blank" rel="noreferrer">
              <span>
                <strong>Terms of Service</strong>
                <small>Opens in a new tab — read at your own pace.</small>
              </span>
              <span aria-hidden="true">↗</span>
            </a>
            <div className="wizard__footer">
              <label className="wizard__check">
                <input
                  type="checkbox"
                  checked={termsDone}
                  onChange={(event) => setTermsDone(event.target.checked)}
                />
                <span>
                  I&apos;ve read the Terms of Service and understand which challenges I can run on
                  Darve.
                </span>
              </label>
              <div className="wizard__actions">
                <button type="button" className="wizard__btn wizard__btn--ghost" onClick={goBack}>
                  Back
                </button>
                <button
                  type="button"
                  className="wizard__btn wizard__btn--primary"
                  onClick={continueTerms}
                >
                  Continue
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {step === 4 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">You&apos;re ready</h1>
            <p className="wizard__lead wizard__lead--desktop">
              The dashboard behind this glass is yours — same layout you&apos;ll use every stream.
            </p>
            <p className="wizard__lead wizard__lead--mobile">
              You&apos;re set. Keep this page open on your phone while you stream.
            </p>
            <div className="wizard__panel wizard__panel--desktop">
              <p className="wizard__tips-label">QUICK TIPS</p>
              <ul className="wizard__tips">
                <li>
                  When collection starts, tell viewers to type <strong>#darve</strong> + their
                  challenge idea in chat.
                </li>
                <li>Start with small goals ($10–$20) for your first few challenges.</li>
                <li>The more fun the challenge, the more donations you&apos;ll get!</li>
              </ul>
            </div>
            <div className="wizard__panel wizard__panel--mobile">
              <p>
                Use the Live tab to start a collection, accept a challenge, and declare completion —
                no alt-tab needed.
              </p>
            </div>
            <div className="wizard__actions">
              <button type="button" className="wizard__btn wizard__btn--ghost" onClick={goBack}>
                Back
              </button>
              <a className="wizard__btn wizard__btn--primary" href="/dashboard">
                Open dashboard
              </a>
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
