import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useMatches, useParams, useNavigate, useLocation } from 'react-router-dom';
import { Brand } from '@/design-system/brand';
import {
  Contribution,
  PrivateReceipt,
  ReceiptLookup,
  GuestBoundary,
  ViewerLink,
} from '@/features/contributions/index';
import type { ContributionRuntime } from '@/services/contributions/index';
import '@fontsource/syne/latin-700.css';

function Configured({ runtime }: { runtime: ContributionRuntime }) {
  const { publicId, checkoutId, slug } = useParams(),
    navigate = useNavigate(),
    location = useLocation();
  const { visible, revision } = useSyncExternalStore(
    runtime.subscribe,
    runtime.getSnapshot,
    runtime.getSnapshot,
  );
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    main.current?.focus();
    document.title = (publicId || slug ? 'Support a challenge' : 'Private receipt') + ' · Darve';
  }, [publicId, checkoutId, slug, location.pathname]);
  return (
    <div className="contribution-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="contribution-topbar">
        <a className="contribution-topbar__brand" href="/" title="Darve home">
          <Brand wordmark />
        </a>
      </header>
      <main id="main-content" ref={main} tabIndex={-1} className="contribution-main">
        <div className="contribution-stage">
          {slug ? (
            <ViewerLink runtime={runtime} slug={slug} />
          ) : publicId ? (
            <Contribution
              key={publicId}
              runtime={runtime}
              publicId={publicId}
              onReceipt={(id) => {
                void navigate('/receipts/' + id);
              }}
            />
          ) : checkoutId ? (
            <PrivateReceipt
              key={checkoutId}
              runtime={runtime}
              id={checkoutId}
              visible={visible}
              revision={revision}
            />
          ) : (
            <ReceiptLookup
              onOpen={(id) => {
                void navigate('/receipts/' + id);
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
export function Component() {
  const matches = useMatches();
  const handle = matches.at(-1)?.handle as { apiOrigin?: string } | undefined;
  const origin = handle?.apiOrigin;
  return origin ? (
    <GuestBoundary key={origin} origin={origin}>
      {(runtime) => <Configured runtime={runtime} />}
    </GuestBoundary>
  ) : (
    <main id="main-content" className="message-page">
      <h1>{origin ? 'Opening contribution page…' : 'Contribution service not connected'}</h1>
      <p>
        {origin
          ? 'Checking the configured service.'
          : 'An API connection is required to view current challenge and private receipt records.'}
      </p>
      <a href="/">Return to Darve</a>
    </main>
  );
}
