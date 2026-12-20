// Which language a printed receipt speaks, kept apart from the app's own.
//
// Receipts used to follow the till's UI language: a cashier who works in
// English printed English receipts, even in a shop whose customers read
// Arabic, and the only way to get an Arabic receipt was to switch the whole
// till to Arabic. A store chooses its receipt language once, in printer
// settings, and every receipt and kitchen ticket follows it on every
// transport: ESC/POS text, the raster bitmap, the OS print path and the live
// preview.
//
// The renderers read the language through receiptT() and receiptIsRtl()
// rather than i18n.t() and i18n.language. withReceiptLanguage() sets it for
// the length of one synchronous render and restores what was there before, so
// nested renders and the app's own language are left exactly as they were.
// Keep the callback synchronous: an await inside it would let another render
// see this one's language.

import type { PrinterConfig } from '../../types';
import i18n from '../i18n';

/** A language a receipt can be printed in. */
export type ReceiptLang = 'ar' | 'en';

/** What the store chose: one fixed language, or whatever the app is in. */
export type ReceiptLanguageSetting = NonNullable<PrinterConfig['receiptLanguage']>;

/** The choices printer settings offers, in the order it lists them. */
export const RECEIPT_LANGUAGES: readonly ReceiptLanguageSetting[] = ['app', 'ar', 'en'];

let active: ReceiptLang | null = null;

function appLanguage(): ReceiptLang {
  return i18n.language === 'ar' ? 'ar' : 'en';
}

/**
 * The language a receipt printed with this config comes out in. A config
 * saved before the setting existed has none, and follows the app as it always
 * did.
 */
export function resolveReceiptLanguage(
  config?: Pick<PrinterConfig, 'receiptLanguage'> | null,
): ReceiptLang {
  const pref = config?.receiptLanguage;
  return pref === 'ar' || pref === 'en' ? pref : appLanguage();
}

/** The language of the receipt being rendered right now. */
export function receiptLanguage(): ReceiptLang {
  return active ?? appLanguage();
}

/** True while an Arabic (right-to-left) receipt is being rendered. */
export function receiptIsRtl(): boolean {
  return receiptLanguage() === 'ar';
}

/**
 * A translation in the receipt's language. Same lookup as i18n.t(), so a key
 * missing from one catalogue still falls back to English, then to
 * `defaultValue`.
 */
export function receiptT(key: string, defaultValue?: string): string {
  return i18n.t(key, { lng: receiptLanguage(), defaultValue });
}

/**
 * Runs one synchronous render in the language `config` asks for. Nested calls
 * are safe: each restores the language that was active before it.
 */
export function withReceiptLanguage<T>(
  config: Pick<PrinterConfig, 'receiptLanguage'> | null | undefined,
  render: () => T,
): T {
  const previous = active;
  // No config at all means "no opinion": keep whatever an outer render set.
  active = config ? resolveReceiptLanguage(config) : receiptLanguage();
  try {
    return render();
  } finally {
    active = previous;
  }
}
