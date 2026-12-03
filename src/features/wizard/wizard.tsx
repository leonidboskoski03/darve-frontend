import { useEffect, useRef, type ReactNode } from 'react';
import { NavigationLink } from '@/design-system/navigation-link';
import { wizardSteps, type WizardStep } from './steps';
import './wizard.css';

const stepTitles: Record<WizardStep, string> = {
  welcome: 'Welcome to Darve',
  terms: 'Review the Terms of Service',
  overlay: 'Overlay (OBS / Streamlabs)',
  payouts: 'Connect payouts',
  ready: 'You’re ready',
};

export function Wizard({
  step,
  onStep,
  accountName,
  signInProvider,
  onCheckSession,
  notice,
  terms,
  overlay,
  payouts,
  connections,
  returnTo,
}: {
  step: WizardStep;
  onStep: (step: WizardStep) => void;
  accountName: string | null;
  signInProvider: string | null;
  onCheckSession: () => void;
  notice: string | null;
  terms: ReactNode;
  overlay: ReactNode;
  payouts: ReactNode;
  connections: ReactNode;
  returnTo: string | null;
}) {
  const index = wizardSteps.indexOf(step);
  const title = useRef<HTMLHeadingElement>(null);
  const previous = useRef(step);

  useEffect(() => {
    if (previous.current === step) return;
    previous.current = step;
    title.current?.focus();
  }, [step]);

  return (
    <div className="wizard">
      <div className="wizard__backdrop" aria-hidden="true" />
      <div className="wizard__veil" aria-hidden="true" />
      <div className="wizard__card">
        <div
          className="wizard__progress"
          style={{ width: ((index + 1) / wizardSteps.length) * 100 + '%' }}
          aria-hidden="true"
        />
        <header className="wizard__head">
          <span className="wizard__number">
            Step {index + 1} of {wizardSteps.length}
          </span>
        </header>
        <section className="wizard__body" aria-labelledby="wizard-title">
          <h1 id="wizard-title" ref={title} tabIndex={-1}>
            {stepTitles[step]}
          </h1>
          {notice && (
            <p className="wizard__note" role="status">
              {notice}
            </p>
          )}
          {step === 'welcome' && (
            <>
              <p className="wizard__lead">
                You’re already signed in. Review the account terms, connect your Darve Overlay in
                OBS / Streamlabs, then connect Stripe or PayPal so contributions can reach you.
              </p>
              <div className="wizard__note">
                <strong>Signed in as {accountName || 'your Darve account'}.</strong>
                {signInProvider && <p>Sign-in return from {signInProvider}.</p>}
                <p>We’ll send you to your dashboard when you finish.</p>
              </div>
              <button
                type="button"
                className="wizard__btn wizard__btn--primary wizard__btn--block"
                onClick={() => onStep('terms')}
              >
                Begin setup
              </button>
              <button
                type="button"
                className="wizard__btn wizard__btn--ghost"
                onClick={onCheckSession}
              >
                Check setup status
              </button>
            </>
          )}
          {step === 'terms' && (
            <>
              <p className="wizard__lead">
                Review the Terms of Service so you know which challenges are allowed on Darve before
                you go live.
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
              <a
                className="wizard__terms-link"
                href="/legal/terms"
                target="_blank"
                rel="noreferrer"
              >
                <span>
                  <strong>Terms of Service</strong>
                  <small>Opens in a new tab. Read at your own pace.</small>
                </span>
                <span aria-hidden="true">↗</span>
              </a>
              {terms}
            </>
          )}
          {step === 'overlay' && (
            <>
              <p className="wizard__lead">Add Darve as a browser source in OBS / Streamlabs.</p>
              {overlay}
            </>
          )}
          {step === 'payouts' && (
            <>
              <p className="wizard__lead">
                Connect and verify the accounts that receive viewer contributions. Bank and wallet
                details stay with Stripe Connect or your PayPal seller account.
              </p>
              <p className="wizard__lead">
                A platform fee applies; see the{' '}
                <NavigationLink to="/legal/terms">Terms of Service</NavigationLink>.
              </p>
              {payouts}
            </>
          )}
          {step === 'ready' && (
            <>
              <p className="wizard__lead">
                You’re set. Open the dashboard when you’re ready to stream.
              </p>
              <div className="wizard__panel">
                <p className="wizard__tips-label">QUICK TIPS</p>
                <ul className="wizard__tips">
                  <li>
                    When collection starts, tell viewers to type <strong>#darve</strong> + their
                    challenge idea in chat.
                  </li>
                  <li>Start with small goals ($10–$20) for your first few challenges.</li>
                  <li>Choose challenges your viewers will enjoy seeing you perform.</li>
                </ul>
              </div>
              <section className="wizard__panel" aria-label="Streaming connections">
                <h2>Streaming connections</h2>
                {connections}
                <NavigationLink to="/integrations">Manage streaming connections</NavigationLink>
              </section>
              {returnTo && (
                <NavigationLink to={returnTo}>Continue to the requested page</NavigationLink>
              )}
            </>
          )}
          {index > 1 && (
            <div className="wizard__actions">
              <button
                type="button"
                className="wizard__btn wizard__btn--ghost"
                onClick={() => onStep(wizardSteps[index - 1]!)}
              >
                Back
              </button>
              {step === 'ready' ? (
                <NavigationLink className="wizard__btn wizard__btn--primary" to="/dashboard">
                  Open dashboard
                </NavigationLink>
              ) : (
                <button
                  type="button"
                  className="wizard__btn wizard__btn--primary"
                  onClick={() => onStep(wizardSteps[index + 1]!)}
                >
                  {step === 'payouts' ? 'Skip for now' : 'Continue'}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
