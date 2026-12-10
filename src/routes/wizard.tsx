import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConnectionLoading } from '@/design-system/connection-loading';
import { LoadingState } from '@/design-system/loading-state';
import { ChatReadingNotice, WizardTerms } from '@/features/creator-access/index';
import { useOverlaySelection } from '@/features/overlay-settings/index';
import { usePayoutSetupProgress, WizardPayouts } from '@/features/payout-settings/index';
import { useCreatorSession } from '@/features/session-status/index';
import {
  isWizardStep,
  OverlayStep,
  PayPalMark,
  StripeMark,
  resolveWizardStep,
  Wizard,
  type WizardStep,
} from '@/features/wizard/index';
import { createCreatorAccessClient } from '@/services/creator-access/index';
import { createOverlayOwner } from '@/services/overlay/index';
import { rememberSetupPayoutReturn, safeCreatorReturn } from '@/services/identity-navigation/index';

function ConfiguredWizard() {
  const { controller, snapshot } = useCreatorSession();
  const [search, setSearch] = useSearchParams();
  const termsAccepted = snapshot.user?.termsStatus.status === 'accepted';
  const requested = search.get('step');
  const automatic = !isWizardStep(requested);
  const overlayClient = useMemo(() => createOverlayOwner(controller), [controller]);
  const access = useMemo(
    () => createCreatorAccessClient({ origin: controller.origin!, session: controller }),
    [controller],
  );
  const selection = useOverlaySelection(
    overlayClient,
    snapshot.scope,
    termsAccepted && (automatic || requested === 'overlay'),
  );
  const payouts = usePayoutSetupProgress(controller, termsAccepted && automatic);
  const pending =
    termsAccepted &&
    automatic &&
    (selection.isPending || (Boolean(selection.data) && payouts.loading));
  const step = resolveWizardStep(requested, {
    termsAccepted,
    overlayExists: Boolean(selection.data),
    payoutsConnected: payouts.connected,
  });

  useEffect(() => {
    document.title = 'Setup wizard · Darve';
  }, []);
  useEffect(() => {
    if (pending || requested === step) return;
    const next = new URLSearchParams(search);
    next.set('step', step);
    void setSearch(next, { replace: true });
  }, [pending, requested, search, setSearch, step]);
  useEffect(() => {
    if (step === 'payouts') rememberSetupPayoutReturn(false);
  }, [step]);

  function goTo(nextStep: WizardStep) {
    const next = new URLSearchParams(search);
    next.set('step', nextStep);
    void setSearch(next);
  }

  const returnTo = safeCreatorReturn(search.get('returnTo'));
  // Straight after a sign-in the return's cover stays up until setup is known.
  if (pending)
    return search.has('oauth_result') ? (
      <ConnectionLoading cover label="Signing you in…" />
    ) : (
      <LoadingState label="Checking setup progress" />
    );

  return (
    <Wizard
      step={step}
      onStep={goTo}
      returnTo={returnTo && !/^\/(wizard|onboarding)(?:[/?#]|$)/i.test(returnTo) ? returnTo : null}
      terms={
        <WizardTerms
          client={access}
          session={controller}
          snapshot={snapshot}
          onBack={() => goTo('welcome')}
          onContinue={() => goTo('overlay')}
        />
      }
      overlay={
        <OverlayStep
          client={overlayClient}
          scope={snapshot.scope}
          onRefresh={() => {
            void selection.refetch();
          }}
        />
      }
      payouts={
        <WizardPayouts
          session={controller}
          marks={{ stripe: <StripeMark />, paypal: <PayPalMark /> }}
          onProviderHandoff={() => rememberSetupPayoutReturn(true)}
          onBack={() => goTo('overlay')}
          onNext={() => goTo('ready')}
        />
      }
      chatNotice={
        <ChatReadingNotice
          session={controller}
          scope={snapshot.scope}
          className="wizard__panel wizard__chat-notice"
        />
      }
    />
  );
}

export function Component() {
  const { snapshot } = useCreatorSession();
  return <ConfiguredWizard key={snapshot.scope.id} />;
}
