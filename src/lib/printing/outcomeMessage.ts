import type { TFunction } from 'i18next';
import type { PrinterConfig } from '../../types';
import type { HardwarePrintOutcome } from './hardwarePrint';

/** What to tell the operator about a print that did not come out, or null when it did. */
export function printFailureMessage(
  outcome: HardwarePrintOutcome,
  printerType: PrinterConfig['type'],
  t: TFunction,
): string | null {
  switch (outcome) {
    case 'printed':
      return null;
    case 'popup-blocked':
      return t('history.standardPrintBlocked');
    case 'unsupported':
      return t('print.unsupported', { type: printerType.toUpperCase() });
    case 'no-device':
      return t('print.noDevice');
    case 'error':
      return t('print.error');
  }
}
