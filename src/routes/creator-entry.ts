import { safeCreatorReturn } from '@/services/identity-navigation/index';

export function creatorEntry(termsAccepted: boolean, callback: string, returnTo: string | null) {
  if (termsAccepted) return returnTo ?? '/dashboard' + callback;

  const query = new URLSearchParams(callback);
  if (returnTo) {
    const target = new URL(returnTo, 'https://darve.invalid');
    if (/^\/(wizard|onboarding)\/?$/i.test(target.pathname)) {
      for (const [name, value] of query) target.searchParams.set(name, value);
      return '/wizard' + target.search + target.hash;
    }
    const safe = safeCreatorReturn(returnTo);
    if (safe) query.set('returnTo', safe);
  }
  return '/wizard' + (query.size ? '?' + query.toString() : '');
}
