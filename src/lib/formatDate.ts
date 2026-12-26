import i18n from './i18n';

/**
 * The locale dates are written in: the app's language, never the machine's.
 *
 * `toLocaleString()` with no locale follows Windows, so an Arabic till on an
 * English machine showed "Dec 24, 2026" in the middle of Arabic screens, and an
 * English one on an Arabic machine the reverse. When the machine is set to a
 * region of the same language, that region's habits (day first, 24 hours) are
 * kept.
 */
export function dateLocale(language: string = i18n.language): string {
  const lang = language === 'ar' ? 'ar' : 'en';
  const machine = typeof navigator === 'undefined' ? [] : (navigator.languages ?? []);
  return (
    machine.find((tag) => tag.toLowerCase().startsWith(`${lang}-`)) ??
    (lang === 'ar' ? 'ar-JO' : 'en-GB')
  );
}

// Latin digits in Arabic too, like every price in the app, and always the
// Gregorian calendar: older browsers read ar-SA as Hijri.
const FIXED = { numberingSystem: 'latn', calendar: 'gregory' } as const;
// A named month cannot be read the wrong way round, in either direction.
const DATE = { day: 'numeric', month: 'short', year: 'numeric' } as const;
const TIME = { hour: 'numeric', minute: '2-digit' } as const;

/** Anything `new Date()` reads: a stored ISO string, a timestamp or a Date. */
export type DateInput = string | number | Date;

/** A calendar day, such as "24 Dec 2026". */
export function showDate(
  value: DateInput,
  options: Intl.DateTimeFormatOptions = DATE,
  language?: string,
): string {
  return new Date(value).toLocaleDateString(dateLocale(language), { ...FIXED, ...options });
}

/** A day where there is little room: the year only when it is not this one. */
export function shortDate(value: DateInput): string {
  const thisYear = new Date(value).getFullYear() === new Date().getFullYear();
  return showDate(value, thisYear ? { day: 'numeric', month: 'short' } : DATE);
}

/** A time of day, such as "3:45 PM". */
export function showTime(value: DateInput, language?: string): string {
  return new Date(value).toLocaleTimeString(dateLocale(language), { ...FIXED, ...TIME });
}

/** A day and time together, such as "24 Dec 2026, 3:45 PM". */
export function showDateTime(value: DateInput, language?: string): string {
  return new Date(value).toLocaleString(dateLocale(language), { ...FIXED, ...DATE, ...TIME });
}
