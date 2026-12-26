import { useAuthStore } from '../../stores/authStore';
import { useCustomerStore } from '../../stores/customerStore';
import { useProductStore } from '../../stores/productStore';
import { useSaleStore, type SaleOperator } from '../../stores/saleStore';
import { rebuildCart, restoreDiscount } from './restoreSale';
import type { RegisterCartStart } from './useRegisterCart';

export interface OpenedSale extends RegisterCartStart {
  /** Whoever left this sale open, when that is not the operator who is signed in now. */
  leftBy: SaleOperator | null;
  /** Names of the products whose price or stock changed while the register was closed. */
  changed: string[];
  pointsReduced: boolean;
}

const NOTHING_OPEN: OpenedSale = {
  cart: [],
  customerId: null,
  discountType: 'none',
  discountInput: '',
  loyaltyPointsToUse: 0,
  leftBy: null,
  changed: [],
  pointsReduced: false,
};

/** The sale this terminal still has under way, checked against the catalogue and customers as they are now. */
export function readOpenSale(): OpenedSale {
  const { sale } = useSaleStore.getState();
  if (!sale) return NOTHING_OPEN;

  const { currentUser } = useAuthStore.getState();
  const isMine = !sale.operator || !currentUser || sale.operator.id === currentUser.id;
  const { cart, restocked, repriced } = rebuildCart(
    sale.items,
    useProductStore.getState().products,
  );
  const changed = [...new Set([...restocked, ...repriced])];
  // With nothing left to sell there is no sale to hand over, only another operator's customer and discount.
  if (cart.length === 0 && !isMine) return { ...NOTHING_OPEN, changed };

  const discount = restoreDiscount(sale, useCustomerStore.getState().customers);
  const isTyped = discount.discountType === 'percentage' || discount.discountType === 'fixed';
  // A discount box that was opened but never filled in is not a discount.
  const isUnfinished = isTyped && !(parseFloat(discount.discountInput) > 0);
  return {
    cart,
    customerId: discount.customerId,
    discountType: isUnfinished ? 'none' : discount.discountType,
    discountInput: isUnfinished ? '' : discount.discountInput,
    loyaltyPointsToUse: discount.loyaltyPointsToUse,
    leftBy: isMine ? null : sale.operator,
    changed,
    pointsReduced: discount.pointsReduced,
  };
}
