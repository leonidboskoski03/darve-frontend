/**
 * Browser storage for the creator's next-collection settings (platform, length, context, pin).
 * Kept per creator; the owning feature validates what it reads back. Stream delay is not stored
 * here: it is an account setting on the server.
 */
const key = (userId: string) => `darve.stream-settings.${userId}`;

export function readStreamSettings(userId: string): unknown {
  try {
    const raw = localStorage.getItem(key(userId));
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

export function writeStreamSettings(userId: string, value: unknown) {
  try {
    localStorage.setItem(key(userId), JSON.stringify(value));
  } catch {
    // Keep the settings for this page when browser storage is unavailable.
  }
}

/**
 * The creator's open round: started here and not yet picked from. Lets the dashboard and the
 * top bar bring the streamer back to it from any page. The server stays the authority: readers
 * re-check the round itself before showing it.
 */
const openKey = (userId: string) => `darve.open-round.${userId}`;
const openEvent = 'darve:open-round';

export function readOpenRound(userId: string): string | null {
  try {
    return localStorage.getItem(openKey(userId));
  } catch {
    return null;
  }
}

export function writeOpenRound(userId: string, roundId: string | null) {
  try {
    if (roundId) localStorage.setItem(openKey(userId), roundId);
    else localStorage.removeItem(openKey(userId));
  } catch {
    // Without browser storage the round is only reachable from its URL.
  }
  window.dispatchEvent(new Event(openEvent));
}

export function subscribeOpenRound(notify: () => void) {
  window.addEventListener(openEvent, notify);
  window.addEventListener('storage', notify);
  return () => {
    window.removeEventListener(openEvent, notify);
    window.removeEventListener('storage', notify);
  };
}
