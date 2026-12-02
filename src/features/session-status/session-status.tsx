import { useEffect, useId, useRef, useState } from 'react';
import { LogOut, Smartphone, UserRound } from 'lucide-react';
import { Button } from '@/design-system/button';
import { PhoneRemoteDialog } from './phone-remote-dialog';
import { useCreatorSession } from './session-context';
import './session-status.css';

/** Minimal connection status for the transport foundation; actual onboarding remains F03. */
export function SessionStatus() {
  const { controller, snapshot } = useCreatorSession();
  const [open, setOpen] = useState(false);
  const [phoneRemoteOpen, setPhoneRemoteOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const toggleId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const wrap = wrapRef.current;
      if (wrap && !wrap.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (snapshot.phase === 'unconfigured') return null;

  if (snapshot.phase === 'authenticated') {
    const name = snapshot.user?.displayName?.trim() || 'Creator';
    return (
      <div
        className={`session-status session-status--profile${open ? ' is-open' : ''}`}
        ref={wrapRef}
      >
        <button
          type="button"
          className="session-status__toggle"
          id={toggleId}
          aria-label="Account menu"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="session-status__name" title={name}>
            {name}
          </span>
          <span className="session-status__avatar" aria-hidden="true">
            <UserRound size={16} strokeWidth={2.25} />
          </span>
          <svg
            aria-hidden="true"
            className="session-status__chevron"
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
          >
            <path
              d="m3.5 6 4.5 4 4.5-4"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
            />
          </svg>
        </button>
        <div className="session-status__menu" id={menuId} role="menu" hidden={!open}>
          <a
            className="session-status__item"
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
          >
            <UserRound size={16} aria-hidden="true" />
            <span>My account</span>
          </a>
          <button
            type="button"
            className="session-status__item session-status__item--phone-remote"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setPhoneRemoteOpen(true);
            }}
          >
            <Smartphone size={16} aria-hidden="true" />
            <span>Phone remote</span>
          </button>
          <div className="session-status__divider" role="separator" />
          <button
            type="button"
            className="session-status__item session-status__item--danger"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              const leaveToLanding = Boolean(document.querySelector('.workspace-shell'));
              void controller.logout().then(() => {
                if (leaveToLanding && controller.getSnapshot().phase === 'signed_out') {
                  location.assign('/welcome');
                }
              });
            }}
          >
            <LogOut size={16} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
        <PhoneRemoteDialog open={phoneRemoteOpen} onDismiss={() => setPhoneRemoteOpen(false)} />
      </div>
    );
  }

  return (
    <div className="session-status">
      <p role="status">
        {
          {
            loading: 'Checking your session…',
            signed_out: 'Signed out',
            expired: 'Signed out',
            unavailable: 'Session unavailable. No action has been confirmed.',
            signing_out: 'Signing out…',
            logout_unconfirmed: 'Sign-out could not be confirmed. Private content is hidden.',
          }[snapshot.phase]
        }
      </p>
      {['unavailable', 'expired'].includes(snapshot.phase) ? (
        <Button
          tone="secondary"
          onClick={() => {
            void controller.inspect();
          }}
        >
          Check session
        </Button>
      ) : null}
      {snapshot.phase === 'logout_unconfirmed' ? (
        <Button
          tone="secondary"
          onClick={() => {
            void controller.logout();
          }}
        >
          Retry sign out
        </Button>
      ) : null}
    </div>
  );
}
