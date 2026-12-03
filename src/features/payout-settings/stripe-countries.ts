import type { MenuSelectOption } from '@/design-system/menu-select';

/**
 * Countries where Stripe lets a new account accept card payments (Stripe's merchant
 * availability list; each is also present in Stripe's /v1/country_specs). Countries
 * Stripe supports only for cross-border payouts are left out: Darve requests the
 * card_payments capability when it creates an account, which those cannot hold.
 */
export const stripeAccountCountries = [
  'AE',
  'AT',
  'AU',
  'BE',
  'BG',
  'BR',
  'CA',
  'CH',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'ES',
  'FI',
  'FR',
  'GB',
  'GI',
  'GR',
  'HK',
  'HR',
  'HU',
  'IE',
  'IT',
  'JP',
  'LI',
  'LT',
  'LU',
  'LV',
  'MT',
  'MX',
  'MY',
  'NL',
  'NO',
  'NZ',
  'PL',
  'PT',
  'RO',
  'SE',
  'SG',
  'SI',
  'SK',
  'TH',
  'US',
] as const;

let cached: MenuSelectOption[] | null = null;

/** Country options sorted by their English name, for example "Poland". */
export function stripeCountryOptions(): MenuSelectOption[] {
  if (cached) return cached;
  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  cached = stripeAccountCountries
    .map((code) => ({ value: code, label: names.of(code) ?? code }))
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
  return cached;
}

/** The browser's region when Stripe supports it, otherwise no preselection. */
export function likelyStripeCountry(
  languages: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages,
): string {
  for (const tag of languages) {
    try {
      const region = new Intl.Locale(tag).region;
      if (region && (stripeAccountCountries as readonly string[]).includes(region)) return region;
    } catch {
      // Ignore malformed language tags.
    }
  }
  return '';
}
