import type { Customer, HeldOrder, HeldOrderItem, Product } from '../../types';
import {
  availableStock,
  hasVariants,
  lineKey,
  variantCost,
  variantLabel,
  variantPrice,
} from '../../lib/variants';
import type { RegisterCartLine } from './useRegisterCart';

/** The cart as the snapshot that held orders and the open sale both store. */
export function snapshotCart(cart: RegisterCartLine[]): HeldOrderItem[] {
  return cart.map(({ product, variant, modifiers, quantity }) => ({
    productId: product.id,
    productName: product.name,
    variantId: variant?.id,
    variantName: variant ? variantLabel(product, variant) || undefined : undefined,
    modifiers,
    price: variantPrice(product, variant),
    cost: variantCost(product, variant),
    quantity,
  }));
}

export interface RebuiltCart {
  cart: RegisterCartLine[];
  /** Names of the lines that were dropped, or cut down to the stock that is left. */
  restocked: string[];
  /** Names of the lines whose price is no longer the one that was stored. */
  repriced: string[];
}

/** Rebuilds a stored cart from today's catalogue, so its prices and stock are live. */
export function rebuildCart(items: HeldOrderItem[], products: Product[]): RebuiltCart {
  const byId = new Map(products.map((product) => [product.id, product]));
  const cart: RegisterCartLine[] = [];
  const restocked: string[] = [];
  const repriced: string[] = [];
  // Lines that differ only in their add-ons draw on the same stock.
  const taken = new Map<string, number>();

  for (const item of items) {
    const product = byId.get(item.productId);
    if (!product) {
      restocked.push(item.productName);
      continue;
    }
    // A line naming a variant the catalogue has since dropped is dropped with it, rather than rebuilt as its
    // parent product: the parent is a different thing at a different price with its own stock, and silently
    // substituting it is how a customer gets handed the wrong item.
    const variant = item.variantId
      ? product.variants?.find((candidate) => candidate.id === item.variantId)
      : undefined;
    // The same goes for a product that has been split into variants since: nobody chose which one.
    if (item.variantId ? !variant : hasVariants(product)) {
      restocked.push(item.variantName ? `${product.name} — ${item.variantName}` : product.name);
      continue;
    }
    const stockKey = lineKey(product.id, variant?.id);
    const alreadyTaken = taken.get(stockKey) ?? 0;
    const left = Math.max(0, availableStock(product, variant?.id) - alreadyTaken);
    const quantity = Math.min(item.quantity, left);
    taken.set(stockKey, alreadyTaken + quantity);
    if (quantity !== item.quantity) restocked.push(product.name);
    if (quantity <= 0) continue;
    if (variantPrice(product, variant) !== item.price) repriced.push(product.name);
    cart.push({ product, variant, modifiers: item.modifiers, quantity });
  }
  return { cart, restocked, repriced };
}

export interface RestoredDiscount extends Pick<
  HeldOrder,
  'customerId' | 'discountType' | 'discountInput' | 'loyaltyPointsToUse'
> {
  /** True when the customer no longer has all the points the discount was going to spend. */
  pointsReduced: boolean;
}

/**
 * The customer and discount of a stored cart, checked against the customer as they are now. Points are not
 * reserved while an order waits, so they may have been spent since: it resumes with what is left.
 */
export function restoreDiscount(
  stored: Pick<HeldOrder, 'customerId' | 'discountType' | 'discountInput' | 'loyaltyPointsToUse'>,
  customers: Customer[],
): RestoredDiscount {
  const customer = customers.find((candidate) => candidate.id === stored.customerId);
  const loyaltyPointsToUse = Math.min(stored.loyaltyPointsToUse, customer?.points ?? 0);
  const isLoyalty = stored.discountType === 'loyalty';
  return {
    customerId: customer?.id ?? null,
    discountType: isLoyalty && loyaltyPointsToUse <= 0 ? 'none' : stored.discountType,
    discountInput: stored.discountInput,
    loyaltyPointsToUse,
    pointsReduced: isLoyalty && loyaltyPointsToUse < stored.loyaltyPointsToUse,
  };
}
