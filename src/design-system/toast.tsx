import { useEffect, useRef, useSyncExternalStore } from 'react';
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';

import { dismissToast, subscribeToasts, toastSnapshot, type ToastItem } from './toast-store';

const icons = { success: CircleCheck, info: Info, warning: CircleAlert, error: CircleAlert };

function Toast({ item }: { item: ToastItem }) {
  const paused = useRef(false);
  useEffect(() => {
    if (!item.duration) return;
    let left = item.duration;
    let started = Date.now();
    let timer = 0;
    const run = () => {
      started = Date.now();
      timer = window.setTimeout(() => dismissToast(item.id), left);
    };
    const tick = window.setInterval(() => {
      // Hover or focus holds the toast open; the remaining time resumes afterwards.
      if (paused.current && timer) {
        window.clearTimeout(timer);
        timer = 0;
        left -= Date.now() - started;
      } else if (!paused.current && !timer) run();
    }, 200);
    run();
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(tick);
    };
  }, [item.id, item.duration]);
  const Icon = icons[item.tone];
  return (
    <li
      className={`ds-toast ds-toast--${item.tone}`}
      role={item.tone === 'error' ? 'alert' : undefined}
      onPointerEnter={() => (paused.current = true)}
      onPointerLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)}
      onBlur={() => (paused.current = false)}
    >
      <Icon className="ds-toast__icon" size={18} aria-hidden="true" />
      <div className="ds-toast__text">
        <p className="ds-toast__title">{item.title}</p>
        {item.body ? <p className="ds-toast__body">{item.body}</p> : null}
      </div>
      <button
        type="button"
        className="ds-toast__close"
        aria-label="Dismiss notification"
        onClick={() => dismissToast(item.id)}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

/** Mount once per app. The list is a polite live region, so new toasts are announced. */
export function Toaster() {
  const list = useSyncExternalStore(subscribeToasts, toastSnapshot, toastSnapshot);
  return (
    <section className="ds-toaster" aria-label="Notifications">
      <ol aria-live="polite" aria-relevant="additions">
        {list.map((item) => (
          <Toast key={item.id} item={item} />
        ))}
      </ol>
    </section>
  );
}
