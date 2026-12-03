import { useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LoadingState } from '@/design-system/loading-state';
import { ConnectionSummary, Terms } from '@/features/creator-access/index';
import { useOverlaySelection } from '@/features/overlay-settings/index';
import { PayoutSettings, usePayoutSetupProgress } from '@/features/payout-settings/index';
import { useCreatorSession } from '@/features/session-status/index';
import {
  isWizardStep,
  OverlayStep,
  resolveWizardStep,
  Wizard,
  type WizardStep,
} from '@/features/wizard/index';
import { createCreatorAccessClient } from '@/services/creator-access/index';
import { createOverlayOwner } from '@/services/overlay/index';
import {
  oauthReturnNotice,
  oauthReturnSearch,
  rememberSetupPayoutReturn,
  safeCreatorReturn,
} from '@/services/identity-navigation/index';

const providerNames = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick' } as const;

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

  const callback = new URLSearchParams(oauthReturnSearch(search.toString()));
  const provider = callback.get('oauth_provider');
  const signInProvider =
    callback.get('oauth_result') === 'success' && provider && Object.hasOwn(providerNames, provider)
      ? providerNames[provider as keyof typeof providerNames]
      : null;
  const returnTo = safeCreatorReturn(search.get('returnTo'));
  if (pending) return <LoadingState label="Checking setup progress" />;

  return (
    <Wizard
      step={step}
      onStep={goTo}
      accountName={snapshot.user?.displayName ?? null}
      signInProvider={signInProvider}
      onCheckSession={() => {
        void controller.inspect();
      }}
      notice={oauthReturnNotice(search.toString(), true)}
      returnTo={returnTo && !/^\/(wizard|onboarding)(?:[/?#]|$)/i.test(returnTo) ? returnTo : null}
      terms={
        <Terms
          client={access}
          session={controller}
          snapshot={snapshot}
          wizard={{ onBack: () => goTo('welcome'), onContinue: () => goTo('overlay') }}
        />
      }
      overlay={
        <OverlayStep
          client={overlayClient}
          scope={snapshot.scope}
          status={
            selection.isFetching || selection.isPending
              ? 'loading'
              : selection.isError
                ? 'unavailable'
                : selection.data
                  ? 'existing'
                  : 'new'
          }
          onRefresh={() => {
            void selection.refetch();
          }}
        />
      }
      payouts={
        <PayoutSettings
          session={controller}
          compact
          onProviderHandoff={() => rememberSetupPayoutReturn(true)}
        />
      }
      connections={<ConnectionSummary session={controller} scope={snapshot.scope} details />}
    />
  );
}

export function Component() {
  const { snapshot } = useCreatorSession();
  return <ConfiguredWizard key={snapshot.scope.id} />;
}
