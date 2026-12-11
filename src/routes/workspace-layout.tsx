import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ChartColumn,
  History,
  Monitor,
  ShoppingBag,
  Wallet,
  Cable,
  Headset,
  MoreHorizontal,
} from 'lucide-react';
import { Brand } from '@/design-system/brand';
import { Dialog } from '@/design-system/dialog';
import '@fontsource/syne/latin-700.css';
import './workspace-layout.css';

const mainNavigation = [
  { href: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { href: '/dashboard/analytics', label: 'Analytics', Icon: ChartColumn },
  { href: '/obs', label: 'Overlay', Icon: Monitor },
  { href: '/shop', label: 'Shop', Icon: ShoppingBag },
  { href: '/challenges', label: 'History', Icon: History },
] as const;

const accountNavigation = [
  { href: '/account/payments', label: 'Payouts', Icon: Wallet },
  { href: '/integrations', label: 'Connections', Icon: Cable },
  { href: '/support', label: 'Support', Icon: Headset },
] as const;

const navigation = [...mainNavigation, ...accountNavigation];

const mobileTabs = [
  { href: '/dashboard', label: 'Live', Icon: LayoutDashboard },
  { href: '/challenges', label: 'History', Icon: History },
] as const;

// Overlay and Shop have no tab of their own on phones, so More carries them.
const moreLinks = [
  { href: '/dashboard/analytics', label: 'Analytics', Icon: ChartColumn },
  { href: '/obs', label: 'Overlay', Icon: Monitor },
  { href: '/shop', label: 'Shop', Icon: ShoppingBag },
  { href: '/account/payments', label: 'Payouts', Icon: Wallet },
  { href: '/integrations', label: 'Connections', Icon: Cable },
  { href: '/support', label: 'Support', Icon: Headset },
] as const;

function pageTitle(pathname: string) {
  if (pathname === '/dashboard/analytics') return 'Analytics';
  const match = navigation.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + '/'),
  );
  if (pathname === '/collection' || pathname.startsWith('/collection/')) return 'Dashboard';
  if (pathname.startsWith('/challenges/')) return 'Challenge';
  if (match) return match.label;
  if (pathname.startsWith('/coins')) return 'Coins';
  if (pathname.startsWith('/templates')) return 'Templates';
  if (pathname === '/account/payments' || pathname.startsWith('/account/payments/'))
    return 'Payout settings';
  if (pathname === '/account/connections' || pathname.startsWith('/integrations'))
    return 'Connections';
  if (pathname.startsWith('/account')) return 'Account';
  if (pathname.startsWith('/support')) return 'Support';
  if (pathname.startsWith('/onboarding')) return 'Setup';
  if (pathname.startsWith('/terms')) return 'Terms';
  return 'Darve';
}

function moreTabActive(pathname: string) {
  return (
    pathname === '/account/connections' ||
    moreLinks.some((item) => pathname === item.href || pathname.startsWith(item.href + '/'))
  );
}

function DesktopNavigation() {
  return (
    <nav className="workspace-navigation" aria-label="Workspace">
      <div className="workspace-navigation__group" role="group" aria-label="Main">
        {mainNavigation.map(({ href, label, Icon }) => (
          <NavLink key={href} to={href} end={href === '/dashboard'}>
            <Icon size={19} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </div>
      <div className="workspace-navigation__group" role="group" aria-label="Account">
        <p className="workspace-navigation__label">Account</p>
        {accountNavigation.map(({ href, label, Icon }) => (
          <NavLink key={href} to={href}>
            <Icon size={19} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

function MoreSheet({ open, onDismiss }: { open: boolean; onDismiss: () => void }) {
  return (
    <Dialog
      open={open}
      title="More"
      description="Jump to another page."
      className="workspace-more-sheet"
      onDismiss={onDismiss}
    >
      <nav className="workspace-more" aria-label="More pages">
        {moreLinks.map(({ href, label, Icon }) => (
          <NavLink key={href} to={href} onClick={onDismiss}>
            <Icon size={20} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    </Dialog>
  );
}

export function Workspace({
  children,
  session,
  notice,
}: {
  children: ReactNode;
  session: ReactNode;
  /** Floating shortcut over every page, such as the way back to a running collection. */
  notice?: ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const { pathname } = useLocation();
  const title = pageTitle(pathname);
  const main = useRef<HTMLElement>(null);
  const moreActive = moreTabActive(pathname);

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
        <DesktopNavigation />
      </aside>
      <div className="workspace-body">
        <header className="workspace-topbar">
          <div className="workspace-topbar__lead">
            <Link className="workspace-topbar__brand" to="/dashboard" title="Darve dashboard">
              <Brand />
            </Link>
            <p className="workspace-topbar__title">{title}</p>
          </div>
          <div className="workspace-session">{session}</div>
        </header>
        <main id="workspace-main" tabIndex={-1} ref={main}>
          {children}
        </main>
        {notice}
      </div>
      <nav className="workspace-tabs" aria-label="Primary">
        {mobileTabs.map(({ href, label, Icon }) => (
          <NavLink
            key={href}
            to={href}
            end={href === '/dashboard'}
            className="workspace-tabs__item"
          >
            <Icon size={22} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          className={
            'workspace-tabs__item workspace-tabs__more' + (moreActive || moreOpen ? ' active' : '')
          }
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={22} aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
      <MoreSheet open={moreOpen} onDismiss={() => setMoreOpen(false)} />
    </div>
  );
}
