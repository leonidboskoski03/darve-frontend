const key = 'darve-creator-return';
const privatePath =
  /^\/(?:dashboard|account(?:\/(?:payments|connections))?|obs|coins|templates|onboarding|wizard|integrations|terms|support(?:\/[\w-]+)?|challenges(?:\/[\w-]+)?|collection(?:\/[\w-]+(?:\/(?:suggestions|analytics))?)?)\/?$/i;
const privateParameter =
  /^(?:token|access_token|id_token|refresh_token|code|state|grant|grantId|error_description)$/i;
const base = 'https://darve.invalid';

export function safeCreatorReturn(value: string | null): string | null {
  if (
    !value ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    [...value].some((character) => character.charCodeAt(0) <= 32)
  )
    return null;
  const url = new URL(value, base);
  if (url.origin !== base || !privatePath.test(url.pathname)) return null;
  for (const name of [...url.searchParams.keys()]) {
    if (privateParameter.test(name)) url.searchParams.delete(name);
  }
  if (
    [...new URLSearchParams(url.hash.slice(1)).keys()].some((name) => privateParameter.test(name))
  )
    url.hash = '';
  return url.pathname + url.search + url.hash;
}

export function rememberCreatorReturn(path: string | null) {
  try {
    if (path) sessionStorage.setItem(key, path);
    else sessionStorage.removeItem(key);
  } catch {
    // Sign-in still works if the browser does not permit tab storage.
  }
}

export function storedCreatorReturn() {
  try {
    return safeCreatorReturn(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

const landingKey = 'darve-sign-in-from-landing';

/** Marks (or clears) a sign-in started from the landing, so a cancel can return there. */
export function rememberLandingSignIn(started: boolean) {
  try {
    if (started) sessionStorage.setItem(landingKey, '1');
    else sessionStorage.removeItem(landingKey);
  } catch {
    // Without tab storage a cancel simply shows the sign-in page.
  }
}

/** Whether the sign-in now returning started on the landing. */
export function startedOnLanding() {
  try {
    return sessionStorage.getItem(landingKey) === '1';
  } catch {
    return false;
  }
}
