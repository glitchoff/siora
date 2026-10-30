/**
 * Country handling for agent setup forms.
 *
 * Two things live here because both the form and the scheduled-run handler need
 * them and they must not drift:
 *
 * - the sentinel a "detect automatically" choice stores;
 * - the resolution from that sentinel to a concrete ISO-3166 alpha-2 code.
 *
 * Detection is *stored at setup time*, not resolved at run time: a scheduled
 * run has no request object, so `request.cf.country` is not available to it.
 * The form detects once, writes the real code, and the run just reads it. The
 * sentinel survives only for rows created before detection ran.
 */

/** Stored value meaning "whatever the user's detected country is". */
export const AUTO_COUNTRY = 'auto'

/**
 * The countries offered in the picker. Not the full ISO list — a newspaper
 * covers a place, and 250 options in a select is worse than 40. `code` is
 * ISO-3166 alpha-2, which is also the `location` param `web_search` wants.
 */
export const COUNTRIES: { code: string; name: string }[] = [
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'IN', name: 'India' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'NZ', name: 'New Zealand' },
  { code: 'IE', name: 'Ireland' },
  { code: 'DE', name: 'Germany' },
  { code: 'FR', name: 'France' },
  { code: 'ES', name: 'Spain' },
  { code: 'IT', name: 'Italy' },
  { code: 'NL', name: 'Netherlands' },
  { code: 'BE', name: 'Belgium' },
  { code: 'CH', name: 'Switzerland' },
  { code: 'AT', name: 'Austria' },
  { code: 'SE', name: 'Sweden' },
  { code: 'NO', name: 'Norway' },
  { code: 'DK', name: 'Denmark' },
  { code: 'FI', name: 'Finland' },
  { code: 'PL', name: 'Poland' },
  { code: 'PT', name: 'Portugal' },
  { code: 'GR', name: 'Greece' },
  { code: 'TR', name: 'Türkiye' },
  { code: 'RU', name: 'Russia' },
  { code: 'UA', name: 'Ukraine' },
  { code: 'AE', name: 'United Arab Emirates' },
  { code: 'SA', name: 'Saudi Arabia' },
  { code: 'IL', name: 'Israel' },
  { code: 'EG', name: 'Egypt' },
  { code: 'ZA', name: 'South Africa' },
  { code: 'NG', name: 'Nigeria' },
  { code: 'KE', name: 'Kenya' },
  { code: 'BR', name: 'Brazil' },
  { code: 'AR', name: 'Argentina' },
  { code: 'MX', name: 'Mexico' },
  { code: 'CL', name: 'Chile' },
  { code: 'CO', name: 'Colombia' },
  { code: 'CN', name: 'China' },
  { code: 'JP', name: 'Japan' },
  { code: 'KR', name: 'South Korea' },
  { code: 'SG', name: 'Singapore' },
  { code: 'MY', name: 'Malaysia' },
  { code: 'ID', name: 'Indonesia' },
  { code: 'PH', name: 'Philippines' },
  { code: 'TH', name: 'Thailand' },
  { code: 'VN', name: 'Vietnam' },
  { code: 'PK', name: 'Pakistan' },
  { code: 'BD', name: 'Bangladesh' },
  { code: 'LK', name: 'Sri Lanka' },
]

/** The display name for a code, or the code itself if unknown. */
export function countryName(code: string | null | undefined): string {
  if (!code) return ''
  return COUNTRIES.find((c) => c.code === code.toUpperCase())?.name ?? code.toUpperCase()
}

/**
 * Resolve a stored country value to a concrete alpha-2 code.
 *
 * Accepts a code (`GB`), a name (`United Kingdom` — what the select stores),
 * the `auto` sentinel, or nothing. Anything unrecognised yields `fallback`
 * rather than being passed through: `web_search` would silently take an
 * invalid `location` and rank nothing.
 */
export function resolveCountry(
  stored: unknown,
  fallback: string = 'US',
): string {
  const v = typeof stored === 'string' ? stored.trim() : ''
  if (!v || v.toLowerCase() === AUTO_COUNTRY) return fallback.toUpperCase()

  const upper = v.toUpperCase()
  if (upper.length === 2) return upper

  // A name from the picker — match case-insensitively, else fall back.
  const byName = COUNTRIES.find((c) => c.name.toLowerCase() === v.toLowerCase())
  return byName?.code ?? fallback.toUpperCase()
}
