const hiddenCompletedKey = 'darve:dashboard-completed-hidden';

/** The id of the completed challenge the streamer closed on the dashboard in this tab, if any. */
export function hiddenCompletedChallenge() {
  try {
    return sessionStorage.getItem(hiddenCompletedKey);
  } catch {
    return null;
  }
}

/** Remembers, for this tab only, that the streamer closed this completed challenge. */
export function hideCompletedChallenge(id: string) {
  try {
    sessionStorage.setItem(hiddenCompletedKey, id);
  } catch {
    // Storage can be unavailable (private mode); hiding then lasts until reload.
  }
}
