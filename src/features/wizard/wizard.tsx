import { useEffect, useRef, type ReactNode } from 'react';
import { NavigationLink } from '@/design-system/navigation-link';
import { wizardSteps, type WizardStep } from './steps';
import './wizard.css';

const stepTitles: Record<WizardStep, string> = {
  welcome: 'Welcome to Darve',
  terms: 'One more step before you’re ready',
  overlay: 'Overlay (OBS / Streamlabs)',
  payouts: 'Connect payouts',
  ready: 'You’re ready',
};

export function StripeMark() {
  return (
    <span className="wizard__btn__mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M13.976 9.15c-2.172-.806-3.356-1.426-3.356-2.409 0-.831.683-1.305 1.901-1.305 2.227 0 4.515.858 6.09 1.631l.89-5.494C18.252.975 15.697 0 12.165 0 7.667 0 4.764 2.372 4.764 6.248c0 4.108 2.756 5.75 7.23 7.414 2.427.917 3.245 1.563 3.245 2.558 0 .978-.84 1.545-2.354 1.545-1.875 0-4.965-.921-6.99-2.109l-.9 5.555C6.417 22.93 9.435 24 12.99 24c4.719 0 8.03-2.355 8.03-6.386 0-4.035-2.48-5.696-7.044-8.464z" />
      </svg>
    </span>
  );
}

export function PayPalMark() {
  return (
    <span className="wizard__btn__mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M7.076 21.337H2.47a.641.641 0 0 1-.633-.74L4.944.901C5.026.382 5.474 0 5.998 0h7.46c2.57 0 4.578.543 5.69 1.81 1.01 1.15 1.304 2.42 1.012 4.287-.023.143-.047.288-.077.437-.983 5.05-4.349 6.797-8.647 6.797h-2.19c-.524 0-.968.382-1.05.9l-1.12 7.106zm14.146-14.42a3.35 3.35 0 0 0-.607-.541c-.013.076-.026.175-.041.254-.93 4.778-4.005 7.201-9.138 7.201h-2.19a.563.563 0 0 0-.556.479l-1.187 7.527h-.506l-.24 1.516a.56.56 0 0 0 .554.647h3.882c.46 0 .85-.334.922-.788.06-.311.76-4.825.76-4.825a.932.932 0 0 1 .922-.788h.58c3.76 0 6.705-1.528 7.565-5.946.36-1.847.174-3.388-.777-4.471z" />
      </svg>
    </span>
  );
}

/** Founder setup wizard layout; each step's real behaviour is supplied by the route. */
export function Wizard({
  step,
  onStep,
  terms,
  overlay,
  payouts,
  chatNotice,
  returnTo,
}: {
  step: WizardStep;
  onStep: (step: WizardStep) => void;
  terms: ReactNode;
  overlay: ReactNode;
  payouts: ReactNode;
  chatNotice: ReactNode;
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
        <div className="wizard__track" aria-hidden="true">
          <div
            className="wizard__progress"
            style={{ width: ((index + 1) / wizardSteps.length) * 100 + '%' }}
          />
        </div>
        <header className="wizard__head">
          <span className="wizard__number">
            Step {index + 1} of {wizardSteps.length}
          </span>
        </header>
        <section className="wizard__body" aria-labelledby="wizard-title">
          <h1 id="wizard-title" ref={title} tabIndex={-1}>
            {stepTitles[step]}
          </h1>
          {step === 'welcome' && (
            <>
              <p className="wizard__lead">
                You&apos;re already signed in. Connect your Darve Overlay in OBS / Streamlabs, then
                connect payouts (Stripe or PayPal) so contributions can reach you when challenges
                complete.
              </p>
              <div className="wizard__note">
                Most streamers finish in about 1 minute. Your dashboard is behind this panel.
                We&apos;ll send you there when you finish.
              </div>
              <button
                type="button"
                className="wizard__btn wizard__btn--primary wizard__btn--block"
                onClick={() => onStep('terms')}
              >
                Begin setup
              </button>
            </>
          )}
          {step === 'terms' && (
            <>
              <p className="wizard__lead">
                Review the Terms of Service so you know which challenges are allowed on Darve, and
                which aren&apos;t, before you go live.
              </p>
              {terms}
            </>
          )}
          {step === 'overlay' && (
            <>
              <p className="wizard__lead">Add Darve as a browser source in OBS / Streamlabs.</p>
              {overlay}
              <div className="wizard__actions">
                <button
                  type="button"
                  className="wizard__btn wizard__btn--ghost"
                  onClick={() => onStep('terms')}
                >
                  Back
                </button>
                <button
                  type="button"
                  className="wizard__btn wizard__btn--primary"
                  onClick={() => onStep('payouts')}
                >
                  Continue
                </button>
              </div>
            </>
          )}
          {step === 'payouts' && (
            <>
              <p className="wizard__lead">
                Connect and verify the accounts that receive viewer contributions. Bank and wallet
                details stay with Stripe Connect or your PayPal seller account, not Darve.
              </p>
              <p className="wizard__lead">
                <strong>A platform fee</strong> applies to tips and payouts through Darve; you keep
                the rest. Stripe or PayPal&apos;s own fees may apply.
              </p>
              {payouts}
            </>
          )}
          {step === 'ready' && (
            <>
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
                  Use the dashboard to start a collection, accept a challenge, and declare
                  completion. No alt-tab needed.
                </p>
              </div>
              {chatNotice}
              <div className="wizard__actions">
                <button
                  type="button"
                  className="wizard__btn wizard__btn--ghost"
                  onClick={() => onStep('payouts')}
                >
                  Back
                </button>
                <NavigationLink
                  className="wizard__btn wizard__btn--primary"
                  to={returnTo ?? '/dashboard'}
                >
                  Open dashboard
                </NavigationLink>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
