import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import type { HeldOrder, HeldOrderItem } from '../types';
import { idbStorage } from '../lib/idbStorage';

/** Who is ringing up a sale: enough to name them once they have locked the till and gone. */
export interface SaleOperator {
  id: string;
  name: string;
}

/** The sale on the register: the same snapshot a held order keeps, before anyone has parked it. */
export interface OpenSale extends Pick<
  HeldOrder,
  'customerId' | 'discountType' | 'discountInput' | 'loyaltyPointsToUse'
> {
  items: HeldOrderItem[];
  /** Whoever started the sale, or took it over since. */
  operator: SaleOperator | null;
}

interface SaleState {
  sale: OpenSale | null;
  /** Records the sale as it now stands. `operator` counts only for a sale that is just starting. */
  saveSale: (sale: Omit<OpenSale, 'operator'>, operator: SaleOperator | null) => void;
  /** Hands the open sale to another operator. */
  claimSale: (operator: SaleOperator) => void;
  clearSale: () => void;
}

/**
 * The sale in progress, kept outside the register screen. The register is unmounted whenever another screen
 * opens or the till locks, and it used to take the cart with it.
 *
 * Persisted so a restart or a power cut in the middle of an order does not lose it, and terminal-local like
 * held orders and tabs: nothing has been sold yet, so there is nothing for another till to see.
 */
export const useSaleStore = create<SaleState>()(
  persist(
    (set, get) => ({
      sale: null,

      saveSale: (sale, operator) => {
        const current = get().sale;
        const isBlank =
          sale.items.length === 0 && sale.customerId === null && sale.discountType === 'none';
        if (isBlank) {
          if (current) set({ sale: null });
          return;
        }
        // The first item starts the sale, so a customer picked by one operator does not make them the owner
        // of what the next one rings up.
        const isUnderWay = current !== null && current.items.length > 0;
        set({ sale: { ...sale, operator: isUnderWay ? current.operator : operator } });
      },

      claimSale: (operator) => {
        const current = get().sale;
        if (current) set({ sale: { ...current, operator } });
      },

      clearSale: () => set({ sale: null }),
    }),
    {
      name: 'pos-open-sale-storage',
      storage: createJSONStorage(() => idbStorage),
      partialize: (state) => ({ sale: state.sale }),
    },
  ),
);
