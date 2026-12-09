import { useEffect, useId, useRef, useState } from 'react';

const CONNECT_OPTIONS = [
  {
    id: 'twitch',
    label: 'Connect with Twitch',
    icon: (
      <path d="M4 2 2 7v14h5v3l4-3h4l7-7V2H4Zm16 11-4 4h-5l-3 3v-3H4V4h16v9Zm-3-6h-2v6h2V7Zm-5 0h-2v6h2V7Z" />
    ),
  },
  {
    id: 'kick',
    label: 'Connect with Kick',
    icon: <path d="M3 3h6v7l5-7h7l-7 9 7 9h-7l-5-7v7H3V3Z" />,
  },
  {
    id: 'youtube',
    label: 'Connect with YouTube',
    icon: (
      <path d="M21.6 7.2a2.8 2.8 0 0 0-2-2C17.9 4.7 12 4.7 12 4.7s-5.9 0-7.6.5a2.8 2.8 0 0 0-2 2A29 29 0 0 0 2 12a29 29 0 0 0 .4 4.8 2.8 2.8 0 0 0 2 2c1.7.5 7.6.5 7.6.5s5.9 0 7.6-.5a2.8 2.8 0 0 0 2-2A29 29 0 0 0 22 12a29 29 0 0 0-.4-4.8ZM10 15.5v-7l6 3.5-6 3.5Z" />
    ),
  },
] as const;

export type ConnectProvider = (typeof CONNECT_OPTIONS)[number]['id'];

/**
 * Each option starts that provider's sign-in straight from the landing when `onConnect`
 * can (the page goes to the provider with no screens in between); otherwise it opens the
 * sign-in page with the provider chosen, which starts it there.
 */
export function ConnectMenu({
  connectHref,
  onConnect,
  label = 'Connect',
  variant = 'accent',
  className,
}: {
  connectHref: string;
  /** Starts the sign-in; returns null when it cannot start here (the link is used then). */
  onConnect?: ((provider: ConnectProvider) => Promise<unknown> | null) | undefined;
  label?: string;
  variant?: 'accent' | 'ghost';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState<ConnectProvider | null>(null);

  // Back from the provider can restore this page from the browser cache mid-handoff.
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setOpening(null);
    };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const wrap = wrapRef.current;
      if (wrap && !wrap.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        wrapRef.current?.querySelector('button')?.focus();
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    const mobile = window.matchMedia('(max-width: 52rem)').matches;
    const previousOverflow = document.body.style.overflow;
    if (mobile) document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      if (mobile) document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const rootClass = [
    'landing-connect',
    variant === 'ghost' ? 'landing-connect--ghost' : 'landing-connect--accent',
    open ? 'is-open' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={rootClass} ref={wrapRef}>
      <button
        type="button"
        className="landing-connect__toggle"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{label}</span>
        {variant === 'accent' ? (
          <svg
            aria-hidden="true"
            className="landing-connect__chevron"
            width="14"
            height="14"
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
        ) : null}
      </button>
      {open ? (
        <button
          type="button"
          className="landing-connect__backdrop"
          aria-label="Close connect menu"
          tabIndex={-1}
          onClick={() => setOpen(false)}
        />
      ) : null}
      <div className="landing-connect__menu" id={menuId} hidden={!open}>
        <p className="landing-connect__sheet-title">Connect your stream</p>
        {CONNECT_OPTIONS.map((option) => (
          <a
            key={option.id}
            className="landing-connect__item"
            href={`${connectHref}?provider=${option.id}`}
            aria-disabled={opening !== null || undefined}
            aria-busy={opening === option.id || undefined}
            onClick={(event) => {
              if (opening) {
                event.preventDefault();
                return;
              }
              const started = onConnect?.(option.id) ?? null;
              if (!started) {
                setOpen(false);
                return;
              }
              event.preventDefault();
              setOpening(option.id);
              const fallback = event.currentTarget.href;
              // If the start fails, the sign-in page takes over and explains why.
              started.catch(() => window.location.assign(fallback));
            }}
          >
            <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
              {option.icon}
            </svg>
            <span>{opening === option.id ? 'Opening sign-in…' : option.label}</span>
            <span aria-hidden="true" className="landing-connect__arrow">
              ↗
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
