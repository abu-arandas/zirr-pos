import { create } from 'zustand';
import type { SaleTransaction } from '../types';

/** The papers one sale can produce. */
export type Printout = 'receipt' | 'kitchen';

/** What did not print for a sale, and why. */
export interface PrintFailure {
  sale: SaleTransaction;
  printouts: Printout[];
  message: string;
}

interface PrintFailureState {
  failure: PrintFailure | null;
  report: (sale: SaleTransaction, printout: Printout, message: string) => void;
  /** The paper came out after all, whichever button printed it. */
  printed: (saleId: string, printout: Printout) => void;
  clear: () => void;
}

/**
 * The last sale whose paper did not come out, until it has printed, the operator puts it aside, or a later sale
 * fails too. Outside the register, so that a look at another screen does not lose it. Not persisted: after a
 * restart, Transactions prints any receipt again.
 */
export const usePrintFailureStore = create<PrintFailureState>((set) => ({
  failure: null,
  report: (sale, printout, message) =>
    set(({ failure }) => ({
      failure: {
        sale,
        message,
        printouts:
          failure?.sale.id === sale.id
            ? [...new Set([...failure.printouts, printout])]
            : [printout],
      },
    })),
  printed: (saleId, printout) =>
    set(({ failure }) => {
      if (failure?.sale.id !== saleId) return {};
      const printouts = failure.printouts.filter((missing) => missing !== printout);
      return { failure: printouts.length > 0 ? { ...failure, printouts } : null };
    }),
  clear: () => set({ failure: null }),
}));
