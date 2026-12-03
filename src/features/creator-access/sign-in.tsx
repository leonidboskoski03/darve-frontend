import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/design-system/button';
import { Brand } from '@/design-system/brand';
import { LoadingState } from '@/design-system/loading-state';
import { ProviderMark } from '@/design-system/provider-mark';
import { type CreatorAccessClient, type Provider } from '@/services/creator-access/index';
import { AccessError } from './error-message';
import { providers } from './provider-options';
export function SignIn({
  client,
  disabledReason,
  beforeSignIn,
  startProvider = null,
  onStartProvider,
}: {
  client: CreatorAccessClient | null;
  disabledReason?: string;
  beforeSignIn?: (() => void) | undefined;
  /** Provider already chosen in the landing Connect menu; its sign-in starts once on arrival. */
  startProvider?: Provider | null | undefined;
  onStartProvider?: (() => void) | undefined;
}) {
  const authorization = useMutation({
    mutationFn: ({ provider, replace }: { provider: Provider; replace: boolean }) =>
      client!.authorize(
        provider,
        { intent: 'sign_in', returnPath: '/', connectionId: null },
        { replace },
      ),
    retry: false,
  });
  const { reset } = authorization;
  // Remembered on arrival because the route clears the choice from the address once it starts.
  const [handoff, setHandoff] = useState(startProvider);
  // Back from the provider can restore this page from the browser cache with the
  // buttons still locked; unlock them so the creator can choose again.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      reset();
      setHandoff(null);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, [reset]);
  const started = useRef(false);
  useEffect(() => {
    if (!startProvider || !client || started.current) return;
    started.current = true;
    beforeSignIn?.();
    onStartProvider?.();
    // Replace this page so Back from the provider returns to where the menu was opened.
    authorization.mutate({ provider: startProvider, replace: true });
  }, [authorization, beforeSignIn, client, onStartProvider, startProvider]);
  // The provider was already chosen in the landing menu: show only a short handoff
  // instead of flashing the chooser. The chooser comes back if the start fails.
  if (handoff && client && !authorization.isError) {
    const label = providers.find((provider) => provider.id === handoff)?.label ?? 'provider';
    return <LoadingState label={`Opening ${label} sign-in…`} />;
  }
  return (
    <section className="creator-card creator-card--narrow" aria-labelledby="connect-title">
      <Brand />
      <p className="creator-step">01 · Your account</p>
      <h1 id="connect-title">Connect your stream to Darve</h1>
      <p className="creator-description">
        Choose the account you stream with. You will continue on the provider’s website to sign in.
      </p>
      <div className="creator-providers">
        {providers.map((provider) => (
          <Button
            key={provider.id}
            tone="secondary"
            className="creator-provider"
            disabled={!client || authorization.isPending || authorization.isSuccess}
            busy={authorization.isPending && authorization.variables?.provider === provider.id}
            aria-disabled={!client || authorization.isPending || authorization.isSuccess}
            onClick={() => {
              if (!authorization.isPending) {
                beforeSignIn?.();
                authorization.mutate({ provider: provider.id, replace: false });
              }
            }}
          >
            <ProviderMark provider={provider.id} />
            <span>Continue with {provider.label}</span>
            <ArrowRight size={18} aria-hidden="true" />
          </Button>
        ))}
      </div>
      {disabledReason ? (
        <p className="creator-unavailable" role="status">
          {disabledReason}
        </p>
      ) : null}
      <AccessError error={authorization.error} />
      {authorization.isSuccess ? <p role="status">Opening the provider’s sign-in page…</p> : null}
      <p className="creator-note">
        Signing in also lets Darve read your chat, so viewers&apos; #darve ideas reach you. Account
        terms and DarveBot posting are asked separately.
      </p>
    </section>
  );
}
