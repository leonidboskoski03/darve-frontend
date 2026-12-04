import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/design-system/button';
import {
  canRetryOverlayIssue,
  copyOverlayAccessLink,
  createOverlayOwner,
  overlayMessage,
} from '@/services/overlay/index';
import type { CreatorSession, CreatorSnapshot } from '@/services/creator-session/index';
import './wizard.css';

function StripeMark() {
  return (
    <span className="wizard__btn__mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 7.667 0 4.764 2.372 4.764 6.248c0 4.108 2.756 5.75 7.23 7.414 2.427.917 3.245 1.563 3.245 2.558 0 .978-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C6.417 22.93 9.435 24 12.99 24c4.719 0 8.03-2.355 8.03-6.386 0-4.035-2.48-5.696-7.044-8.464z" />
      </svg>
    </span>
  );
}

function PayPalMark() {
  return (
    <span className="wizard__btn__mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M7.076 21.337H2.47a.641.641 0 0 1-.633-.74L4.944.901C5.026.382 5.474 0 5.998 0h7.46c2.57 0 4.578.543 5.69 1.81 1.01 1.15 1.304 2.42 1.012 4.287-.023.143-.047.288-.077.437-.983 5.05-4.349 6.797-8.647 6.797h-2.19c-.524 0-.968.382-1.05.9l-1.12 7.106zm14.146-14.42a3.35 3.35 0 0 0-.607-.541c-.013.076-.026.175-.041.254-.93 4.778-4.005 7.201-9.138 7.201h-2.19a.563.563 0 0 0-.556.479l-1.187 7.527h-.506l-.24 1.516a.56.56 0 0 0 .554.647h3.882c.46 0 .85-.334.922-.788.06-.311.76-4.825.76-4.825a.932.932 0 0 1 .922-.788h.58c3.76 0 6.705-1.528 7.565-5.946.36-1.847.174-3.388-.777-4.471z" />
      </svg>
    </span>
  );
}

const STEP_COUNT = 5;

function stepFromUrl() {
  if (typeof window === 'undefined') return 0;
  const raw = new URLSearchParams(window.location.search).get('step');
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(Math.max(Math.trunc(parsed), 0), STEP_COUNT - 1);
}

/** Creator setup wizard — overlay step mirrors OBS Browser Source create/copy. */
export function Wizard({
  session,
  scope,
}: {
  session?: CreatorSession;
  scope?: CreatorSnapshot['scope'];
} = {}) {
  const [step, setStep] = useState(stepFromUrl);
  const [termsDone, setTermsDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [client] = useState(() => (session ? createOverlayOwner(session) : null));
  const [link, setLink] = useState<string | null>(null);
  const [showLink, setShowLink] = useState(false);
  const [issueFinished, setIssueFinished] = useState(false);
  const [issueFailure, setIssueFailure] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    document.title = 'Setup wizard · Darve';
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

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(id);
  }, [copied]);

  const progress = ((step + 1) / STEP_COUNT) * 100;
  const canRetryIssue = issueFailure !== null && canRetryOverlayIssue(issueFailure.error);
  const issueLocked = issueFinished || (issueFailure !== null && !canRetryIssue);
  const canIssue = Boolean(client && scope);

  const goNext = useCallback(() => {
    setStep((value) => Math.min(value + 1, STEP_COUNT - 1));
  }, []);

  const goBack = useCallback(() => {
    setStep((value) => Math.max(value - 1, 0));
  }, []);

  const continueOverlay = useCallback(() => {
    goNext();
  }, [goNext]);

  const continueTerms = useCallback(() => {
    setTermsDone(true);
    goNext();
  }, [goNext]);

  const createOverlayUrl = useCallback(async () => {
    if (busy || issueLocked || !client || !scope) return;
    setBusy(true);
    setIssueFailure(null);
    setNotice('');
    try {
      const result = await client.issue();
      if (scope.signal.aborted) return;
      setLink(result.presentationUrl);
      setShowLink(true);
      setIssueFinished(true);
    } catch (error) {
      if (!scope.signal.aborted) setIssueFailure({ error });
    } finally {
      if (!scope.signal.aborted) setBusy(false);
    }
  }, [busy, client, issueLocked, scope]);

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
          <span className="wizard__number">
            Step {step + 1} of {STEP_COUNT}
          </span>
        </header>

        {step === 0 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">Welcome to Darve</h1>
            <p className="wizard__lead">
              You&apos;re already signed in. Accept the Terms, connect your Darve Overlay in OBS /
              Streamlabs, then connect payouts (Stripe or PayPal) so contributions can reach you
              when challenges complete.
            </p>
            <div className="wizard__note">
              Most streamers finish in about 1 minute. Your dashboard is behind this panel.
              We&apos;ll send you there when you finish.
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
            <h1 id="wizard-title">Accept the Terms</h1>
            <p className="wizard__lead">
              Review the Terms of Service so you know which challenges are allowed on Darve, and
              which aren&apos;t, before you set up overlay and payouts.
            </p>
            <div className="wizard__panel">
              <p>
                <strong>Generally allowed:</strong> good-faith gameplay or performance challenges
                that fit your stream and follow Twitch, Kick, YouTube, and Darve rules.
              </p>
              <p>
                <strong>Not allowed:</strong> anything illegal, harmful, harassing, or that breaks
                Twitch, Kick, YouTube, Stripe, or Darve policies. The full Terms spell this out.
              </p>
            </div>
            <a className="wizard__terms-link" href="/legal/terms" target="_blank" rel="noreferrer">
              <span>
                <strong>Terms of Service</strong>
                <small>Opens in a new tab. Read at your own pace.</small>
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
                  disabled={!termsDone}
                  onClick={continueTerms}
                >
                  Continue
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">Overlay (OBS / Streamlabs)</h1>
            <p className="wizard__lead">Add Darve as a browser source in OBS / Streamlabs.</p>

            <div className="wizard__panel">
              <div className="wizard__panel-head">
                <strong>Copy overlay URL</strong>
                <span>Paste this URL into OBS / Streamlabs as a Browser Source.</span>
              </div>

              {link ? (
                <div className="wizard__overlay-link">
                  <label className="obs-url-field">
                    <span>Darve overlay (paste as a Browser Source)</span>
                    <span className="obs-url-field__row">
                      <input
                        aria-label="Private browser-source URL"
                        type={showLink ? 'text' : 'password'}
                        readOnly
                        value={link}
                        onFocus={(event) => event.target.select()}
                      />
                      <Button
                        tone="secondary"
                        className={copied ? 'obs-copy is-copied' : 'obs-copy'}
                        onClick={() =>
                          void copyOverlayAccessLink(link).then((ok) => {
                            if (scope?.signal.aborted) return;
                            if (ok) {
                              setCopied(true);
                              setNotice('Copied');
                            } else {
                              setCopied(false);
                              setNotice('Couldn’t copy. Select the URL and copy it.');
                            }
                          })
                        }
                      >
                        {copied ? 'Copied' : 'Copy'}
                      </Button>
                    </span>
                  </label>
                  <p className="obs-url-privacy">
                    Keep this link private. Anyone with it can show your overlay.
                  </p>
                  <button
                    type="button"
                    className="obs-url-toggle"
                    aria-pressed={showLink}
                    onClick={() => setShowLink((value) => !value)}
                  >
                    {showLink ? 'Hide URL' : 'Show URL'}
                  </button>
                  {notice ? (
                    <p className="wizard__overlay-status" role="status">
                      {notice}
                    </p>
                  ) : null}
                </div>
              ) : (
                <div className="wizard__overlay-create">
                  {issueFailure ? (
                    <p className="wizard__overlay-status" role="alert">
                      {overlayMessage(issueFailure.error, 'issue')}
                    </p>
                  ) : null}
                  <div className="obs-actions">
                    <Button
                      disabled={issueLocked || busy || !canIssue}
                      aria-busy={busy}
                      onClick={() => void createOverlayUrl()}
                    >
                      {canRetryIssue ? 'Try again' : 'Create overlay URL'}
                    </Button>
                    {!canIssue ? (
                      <p className="obs-actions__hint">
                        Sign in to create your private overlay URL.
                      </p>
                    ) : issueLocked && !canRetryIssue ? (
                      <p className="obs-actions__hint" role="status">
                        This create attempt is finished. Refresh the page if you need a new link.
                      </p>
                    ) : null}
                  </div>
                </div>
              )}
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

        {step === 3 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">Connect payouts</h1>
            <p className="wizard__lead">
              Connect and verify the accounts that receive viewer contributions. Bank and wallet
              details stay with Stripe Connect or your PayPal seller account, not Darve.
            </p>
            <p className="wizard__lead">
              <strong>10% platform fee</strong> on tips and payouts through Darve; you keep the
              rest. Stripe or PayPal&apos;s own fees may apply.
            </p>
            <div className="wizard__providers">
              <button
                type="button"
                className="wizard__btn wizard__btn--secondary wizard__btn--block"
                onClick={goNext}
              >
                <StripeMark />
                Connect Stripe
              </button>
              <button
                type="button"
                className="wizard__btn wizard__btn--secondary wizard__btn--block"
                onClick={goNext}
              >
                <PayPalMark />
                Connect PayPal
              </button>
            </div>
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

        {step === 4 ? (
          <section className="wizard__body" aria-labelledby="wizard-title">
            <h1 id="wizard-title">You&apos;re ready</h1>
            <p className="wizard__lead wizard__lead--desktop">
              The dashboard behind this glass is yours. Same layout you&apos;ll use every stream.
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
                Use the Live tab to start a collection, accept a challenge, and declare completion.
                No alt-tab needed.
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
