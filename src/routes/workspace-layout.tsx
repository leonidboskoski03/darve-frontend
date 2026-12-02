import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, Radio, LayoutDashboard, History, Monitor, ShoppingBag } from 'lucide-react';
import { Brand } from '@/design-system/brand';
import { Button } from '@/design-system/button';
import { Dialog } from '@/design-system/dialog';
import '@fontsource/syne/latin-700.css';
import './workspace-layout.css';

const navigation = [
  { href: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { href: '/collection', label: 'Collection', Icon: Radio },
  { href: '/challenges', label: 'History', Icon: History },
  { href: '/obs', label: 'Overlay', Icon: Monitor },
  { href: '/shop', label: 'Shop', Icon: ShoppingBag },
];

function pageTitle(pathname: string) {
  const match = navigation.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + '/'),
  );
  if (pathname.startsWith('/challenges/')) return 'Challenge';
  if (match) return match.label;
  if (pathname.startsWith('/coins')) return 'Coins';
  if (pathname.startsWith('/templates')) return 'Templates';
  if (pathname === '/account/payments' || pathname.startsWith('/account/payments/'))
    return 'Payout settings';
  if (pathname.startsWith('/account')) return 'My account';
  if (pathname.startsWith('/integrations')) return 'Connections';
  if (pathname.startsWith('/support')) return 'Support';
  if (pathname.startsWith('/onboarding')) return 'Setup';
  if (pathname.startsWith('/terms')) return 'Terms';
  return 'Darve';
}

function Navigation({ close }: { close?: () => void }) {
  return (
    <nav className="workspace-navigation" aria-label="Workspace">
      {navigation.map(({ href, label, Icon }) => (
        <NavLink key={href} to={href} onClick={close}>
          <Icon size={19} aria-hidden="true" />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
export function Workspace({ children, session }: { children: ReactNode; session: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const title = pageTitle(pathname);
  const main = useRef<HTMLElement>(null);
  useEffect(() => {
    main.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);
  return (
    <div className="workspace-shell">
      <a className="skip-link" href="#workspace-main">
        Skip to content
      </a>
      <aside className="workspace-sidebar">
        <Link className="brand-link" to="/" title="Darve home">
          <Brand wordmark />
        </Link>
        <Navigation />
      </aside>
      <div className="workspace-body">
        <header className="workspace-topbar">
          <div>
            <Button
              className="workspace-menu"
              tone="quiet"
              aria-label="Open navigation"
              aria-haspopup="dialog"
              onClick={() => setOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </Button>
            <h1 className="workspace-topbar__title">{title}</h1>
          </div>
          <div className="workspace-session">{session}</div>
        </header>
        <main id="workspace-main" tabIndex={-1} ref={main}>
          {children}
        </main>
      </div>
      <Dialog
        open={open}
        title={title}
        description="Jump to another page."
        onDismiss={() => setOpen(false)}
      >
        <Navigation close={() => setOpen(false)} />
      </Dialog>
    </div>
  );
}
