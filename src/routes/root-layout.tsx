import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { Brand } from '@/design-system/brand';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import { ProviderMark } from '@/design-system/provider-mark';
import {
  CreatorSessionContext,
  SessionStatus,
  useCreatorSession,
} from '@/features/session-status/index';
import { CoinAlerts } from '@/features/coins/index';
import { SupportAlerts } from '@/features/support/index';
import { CollectionReturn } from '@/features/collection/index';
import { ConnectionLoading } from '@/design-system/connection-loading';
import { Workspace } from './workspace-layout';

/** Pages that open inside the signed-in workspace. */
function workspacePage(pathname: string) {
  return (
    pathname === '/terms' ||
    pathname === '/integrations' ||
    pathname === '/dashboard' ||
    pathname.startsWith('/dashboard/') ||
    pathname === '/account' ||
    pathname === '/account/payments' ||
    pathname === '/obs' ||
    pathname === '/shop' ||
    pathname === '/coins' ||
    pathname === '/templates' ||
    pathname === '/support' ||
    pathname.startsWith('/support/') ||
    pathname === '/challenges' ||
    pathname.startsWith('/challenges/') ||
    pathname === '/collection' ||
    pathname.startsWith('/collection/')
  );
}

function SessionLayout() {
  const { controller, snapshot } = useCreatorSession();
  const { pathname, search } = useLocation();
  const signedIn = snapshot.phase === 'authenticated';
  // A reload of a workspace page keeps the branded loading screen it started with until the
  // session is known, instead of flashing the public page frame in between.
  if (snapshot.phase === 'loading' && workspacePage(pathname)) return <ConnectionLoading />;
  return (
    <>
      <Layout
        connected
        signedIn={signedIn}
        notice={
          signedIn ? (
            <CollectionReturn
              key={'collection:' + snapshot.scope.id}
              session={controller}
              snapshot={snapshot}
              shownRound={
                pathname === '/dashboard' ? new URLSearchParams(search).get('round') : null
              }
            />
          ) : null
        }
      />
      {signedIn ? (
        <>
          {/* Notifications for new coins, finished missions and support replies. */}
          <CoinAlerts key={snapshot.scope.id} session={controller} snapshot={snapshot} />
          <SupportAlerts
            key={'support:' + snapshot.scope.id}
            session={controller}
            enabled={!pathname.startsWith('/support')}
          />
        </>
      ) : null}
    </>
  );
}

export function RootLayout() {
  const creator = useContext(CreatorSessionContext);
  return creator ? <SessionLayout /> : <Layout connected={false} signedIn={false} />;
}

function Layout({
  connected,
  signedIn,
  notice,
}: {
  connected: boolean;
  signedIn: boolean;
  notice?: ReactNode;
}) {
  const { pathname } = useLocation();
  const signInRoute = useMatch('/authorize');
  const main = useRef<HTMLElement>(null);
  const previous = useRef(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  // A confirmed sign-out leaves private pages for the landing instead of their sign-in gate.
  const status = <SessionStatus onSignedOut={() => void navigate('/', { replace: true })} />;
  useEffect(() => {
    if (previous.current !== pathname) {
      main.current?.focus();
      previous.current = pathname;
    }
  }, [pathname]);
  if (signedIn && workspacePage(pathname))
    return (
      <Workspace session={connected ? status : <span>Server not connected</span>} notice={notice}>
        <Outlet />
      </Workspace>
    );
  return (
    <div className="site-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="site-header">
        <Link to="/" className="brand-link" aria-label="Darve home">
          <Brand />
          {!signInRoute && <span className="alpha-label">ALPHA</span>}
        </Link>
        <div className="site-header__actions">
          {connected ? status : null}
          <Button
            tone="quiet"
            className="site-menu-button"
            aria-label="Open navigation menu"
            aria-haspopup="dialog"
            onClick={() => setMenuOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </Button>
        </div>
      </header>
      <main id="main-content" ref={main} tabIndex={-1}>
        <Outlet />
      </main>
      <footer className="site-footer">
        <p>© 2026 Darve. Built for streamers.</p>
        <div className="site-socials">
          <a
            href="https://x.com/darveapp"
            aria-label="Darve on X"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="currentColor">
              <path d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-7.4L5.5 22H2.3l7.9-9L1.1 2h6.5l4.5 6.8zM17.9 20h1.7L6.6 3.9H4.8z" />
            </svg>
          </a>
          <a
            href="https://www.youtube.com/@darveapp"
            aria-label="Darve on YouTube"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ProviderMark provider="youtube" size={16} />
          </a>
          <a
            href="https://www.instagram.com/darveapp/"
            aria-label="Darve on Instagram"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden="true"
            >
              <rect x="3" y="3" width="18" height="18" rx="5" />
              <circle cx="12" cy="12" r="4" />
              <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
            </svg>
          </a>
          <a
            href="https://www.tiktok.com/@darveapp"
            aria-label="Darve on TikTok"
            target="_blank"
            rel="noopener noreferrer"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M14 2h4c0 3 1.7 5 4 5v4a9 9 0 0 1-4-1v7a7 7 0 1 1-7-7v4a3 3 0 1 0 3 3z" />
            </svg>
          </a>
        </div>
      </footer>
      <Dialog
        open={menuOpen}
        onDismiss={() => setMenuOpen(false)}
        title="Explore Darve"
        description="Connect your account or learn how Darve works."
        className="site-menu"
      >
        <nav aria-label="Main navigation" className="site-menu__links">
          <Link to="/onboarding" onClick={() => setMenuOpen(false)}>
            Creator workspace
          </Link>
          <Link to="/authorize" onClick={() => setMenuOpen(false)}>
            Connect your stream
          </Link>
          <Link to="/account" onClick={() => setMenuOpen(false)}>
            Account settings
          </Link>
          <Link to="/integrations" onClick={() => setMenuOpen(false)}>
            Account connections
          </Link>
          <Link to="/terms" onClick={() => setMenuOpen(false)}>
            Account terms
          </Link>
          <a href="/welcome#how-it-works" onClick={() => setMenuOpen(false)}>
            How it works
          </a>
        </nav>
      </Dialog>
    </div>
  );
}
