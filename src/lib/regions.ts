// The small amount of regional knowledge first-run setup needs: which country
// suggests which currency, what to preselect from the machine's locale, and what
// to print in front of an amount.
//
// Deliberately NOT here: tax rates. They change by law and by product category,
// so a table in the app would be quietly wrong; setup asks the operator instead.
// Names are not here either — country and currency names come from
// `Intl.DisplayNames` in the active language, which is why this file is a list
// of codes and not a catalogue of translations.

/** Countries offered at setup, with the currency each normally uses (ISO 3166 → ISO 4217). */
export const COUNTRIES: ReadonlyArray<{ code: string; currency: string }> = [
  { code: 'JO', currency: 'JOD' },
  { code: 'AE', currency: 'AED' },
  { code: 'SA', currency: 'SAR' },
  { code: 'KW', currency: 'KWD' },
  { code: 'BH', currency: 'BHD' },
  { code: 'OM', currency: 'OMR' },
  { code: 'QA', currency: 'QAR' },
  { code: 'IQ', currency: 'IQD' },
  { code: 'LB', currency: 'LBP' },
  { code: 'EG', currency: 'EGP' },
  { code: 'PS', currency: 'ILS' },
  { code: 'IL', currency: 'ILS' },
  { code: 'TR', currency: 'TRY' },
  { code: 'TN', currency: 'TND' },
  { code: 'LY', currency: 'LYD' },
  { code: 'MA', currency: 'MAD' },
  { code: 'DZ', currency: 'DZD' },
  { code: 'US', currency: 'USD' },
  { code: 'CA', currency: 'CAD' },
  { code: 'MX', currency: 'MXN' },
  { code: 'BR', currency: 'BRL' },
  { code: 'GB', currency: 'GBP' },
  { code: 'IE', currency: 'EUR' },
  { code: 'DE', currency: 'EUR' },
  { code: 'FR', currency: 'EUR' },
  { code: 'ES', currency: 'EUR' },
  { code: 'IT', currency: 'EUR' },
  { code: 'NL', currency: 'EUR' },
  { code: 'CH', currency: 'CHF' },
  { code: 'IN', currency: 'INR' },
  { code: 'PK', currency: 'PKR' },
  { code: 'BD', currency: 'BDT' },
  { code: 'ID', currency: 'IDR' },
  { code: 'MY', currency: 'MYR' },
  { code: 'SG', currency: 'SGD' },
  { code: 'PH', currency: 'PHP' },
  { code: 'JP', currency: 'JPY' },
  { code: 'KR', currency: 'KRW' },
  { code: 'CN', currency: 'CNY' },
  { code: 'AU', currency: 'AUD' },
  { code: 'NZ', currency: 'NZD' },
  { code: 'ZA', currency: 'ZAR' },
  { code: 'NG', currency: 'NGN' },
  { code: 'KE', currency: 'KES' },
];

/** Every currency offered at setup, once each, by code. */
export const CURRENCY_CODES: ReadonlyArray<string> = [
  ...new Set(COUNTRIES.map((c) => c.currency)),
].sort();

/** The currency a country normally uses, or undefined for one not in the list. */
export function currencyForCountry(country: string | undefined): string | undefined {
  return COUNTRIES.find((c) => c.code === country?.toUpperCase())?.currency;
}

/**
 * The country a locale tag points at — `ar-JO`, `en_GB`, `zh-Hans-CN` — if it is
 * one we offer. A bare language (`en`, `ar`) names no country, and guessing one
 * would preselect somebody else's currency, so it yields nothing.
 *
 * `Intl.Locale` does the parsing because the region is not at a fixed position:
 * a script subtag (`Hans`, `Latn`) can sit between the language and the region.
 * It insists on hyphens, so the underscore form some platforms report is
 * normalised first.
 */
export function countryFromLocale(tag: string | undefined): string | undefined {
  if (!tag) return undefined;
  let region: string | undefined;
  try {
    region = new Intl.Locale(tag.replace(/_/g, '-')).region?.toUpperCase();
  } catch {
    return undefined; // not a well-formed tag
  }
  return COUNTRIES.some((c) => c.code === region) ? region : undefined;
}

/** The country of each time zone a computer in one of COUNTRIES is likely to be set to. */
const ZONES: Record<string, string> = {
  'Asia/Amman': 'JO',
  'Asia/Dubai': 'AE',
  'Asia/Riyadh': 'SA',
  'Asia/Kuwait': 'KW',
  'Asia/Bahrain': 'BH',
  'Asia/Muscat': 'OM',
  'Asia/Qatar': 'QA',
  'Asia/Baghdad': 'IQ',
  'Asia/Beirut': 'LB',
  'Africa/Cairo': 'EG',
  'Asia/Gaza': 'PS',
  'Asia/Hebron': 'PS',
  'Asia/Jerusalem': 'IL',
  'Europe/Istanbul': 'TR',
  'Africa/Tunis': 'TN',
  'Africa/Tripoli': 'LY',
  'Africa/Casablanca': 'MA',
  'Africa/Algiers': 'DZ',
  'America/New_York': 'US',
  'America/Chicago': 'US',
  'America/Denver': 'US',
  'America/Phoenix': 'US',
  'America/Los_Angeles': 'US',
  'America/Toronto': 'CA',
  'America/Vancouver': 'CA',
  'America/Mexico_City': 'MX',
  'America/Sao_Paulo': 'BR',
  'Europe/London': 'GB',
  'Europe/Dublin': 'IE',
  'Europe/Berlin': 'DE',
  'Europe/Paris': 'FR',
  'Europe/Madrid': 'ES',
  'Europe/Rome': 'IT',
  'Europe/Amsterdam': 'NL',
  'Europe/Zurich': 'CH',
  'Asia/Kolkata': 'IN',
  'Asia/Calcutta': 'IN',
  'Asia/Karachi': 'PK',
  'Asia/Dhaka': 'BD',
  'Asia/Jakarta': 'ID',
  'Asia/Kuala_Lumpur': 'MY',
  'Asia/Singapore': 'SG',
  'Asia/Manila': 'PH',
  'Asia/Tokyo': 'JP',
  'Asia/Seoul': 'KR',
  'Asia/Shanghai': 'CN',
  'Australia/Sydney': 'AU',
  'Australia/Melbourne': 'AU',
  'Australia/Brisbane': 'AU',
  'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU',
  'Pacific/Auckland': 'NZ',
  'Africa/Johannesburg': 'ZA',
  'Africa/Lagos': 'NG',
  'Africa/Nairobi': 'KE',
};

/** Windows gives these countries one time zone between them, so the locale may tell them apart. */
const SAME_ZONE: Record<string, readonly string[]> = {
  'Asia/Riyadh': ['KW', 'BH', 'QA'],
  'Asia/Dubai': ['OM'],
};

/**
 * The country to start setup with. The clock comes before the language: computers in Amman are mostly set to
 * the time in Amman and to English (United States), and a till that starts in dollars there starts wrong.
 */
export function suggestCountry(timezone: string, locale: string | undefined): string | undefined {
  const spoken = countryFromLocale(locale);
  if (spoken && SAME_ZONE[timezone]?.includes(spoken)) return spoken;
  return ZONES[timezone] ?? spoken;
}

/**
 * What to print before an amount for a currency: the symbol where there is a
 * recognisable one ("$", "€", "£"), otherwise the ISO code followed by a space,
 * so a dinar total reads `JOD 9.187` and not `JOD9.187`.
 */
export function currencyPrefix(code: string): string {
  const upper = code.trim().toUpperCase();
  let symbol = '';
  try {
    symbol =
      new Intl.NumberFormat('en', {
        style: 'currency',
        currency: upper,
        currencyDisplay: 'narrowSymbol',
      })
        .formatToParts(0)
        .find((part) => part.type === 'currency')?.value ?? '';
  } catch {
    // An unrecognised code: fall through to the code itself.
  }
  // Intl hands back the code when it has no symbol of its own.
  if (!symbol || symbol.toUpperCase() === upper) return `${upper} `;
  return /[A-Za-z]$/.test(symbol) ? `${symbol} ` : symbol;
}

/** The machine's own time zone, which is almost always the business's. */
export function detectTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

/** Every IANA time zone the runtime knows, always including `current`. */
export function timezoneList(current: string): string[] {
  const zones = supportedTimezones();
  return zones.includes(current) ? zones : [current, ...zones];
}

/** What `Intl` can list, or nothing where it cannot (older runtimes throw or omit it). */
function supportedTimezones(): string[] {
  try {
    const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
      .supportedValuesOf;
    return supported ? supported('timeZone') : [];
  } catch {
    return [];
  }
}
