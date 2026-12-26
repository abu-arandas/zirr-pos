// The cash a customer hands over, as the operator keys it in. Pure, so the money checks can run it.
import { roundMoney } from './money';

/** One key of the on-screen number pad. */
export type PadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';

/** Longer than any amount a till takes, and short enough to stay on the screen. */
const MAX_WHOLE_DIGITS = 8;

/** The same text with ٣ and ۳ written as 3, so that a number means the same on any keyboard. */
export function latinDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/**
 * What was typed as an amount the till can read: Latin digits, one decimal point, and no more decimals than the
 * store's money has. Keyboards set to Arabic may send ٣ and ٫, which a number field refuses without a word.
 */
export function cleanAmount(typed: string, digits: number): string {
  const latin = latinDigits(typed)
    .replace(/[٫,]/g, '.')
    .replace(/[^\d.]/g, '');
  const point = latin.indexOf('.');
  const whole = (point < 0 ? latin : latin.slice(0, point))
    .replace(/^0+(?=\d)/, '')
    .slice(0, MAX_WHOLE_DIGITS);
  if (point < 0 || digits === 0) return whole;
  return `${whole || '0'}.${latin.slice(point).replaceAll('.', '').slice(0, digits)}`;
}

/** The amount after one more key on the pad. */
export function pressPadKey(amount: string, key: PadKey, digits: number): string {
  if (key === 'back') return amount.slice(0, -1);
  if (key === '.' && amount.includes('.')) return amount;
  return cleanAmount(amount + key, digits);
}

/**
 * What a customer who does not pay exactly is likely to hand over: the total rounded up to each note there is,
 * smallest first, five at most. The notes follow the size of the total, so a bill of 15,750 is offered 20,000
 * rather than 15,751.
 */
export function likelyNotes(total: number, digits: number): number[] {
  if (!(total > 0)) return [];
  const scale = 10 ** Math.max(0, Math.floor(Math.log10(total)) - 1);
  const amounts = [1, 5, 10, 20, 50, 100].map((note) =>
    roundMoney(Math.ceil(total / (note * scale)) * note * scale, digits),
  );
  return [...new Set(amounts)]
    .filter((amount) => amount > total)
    .sort((a, b) => a - b)
    .slice(0, 5);
}
