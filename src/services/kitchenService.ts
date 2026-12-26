import type { HeldOrderItem, OrderItem, SaleTransaction, Tab } from '../types';
import { isModuleEnabled } from '../lib/businessProfile';
import { routeKitchenTickets } from '../lib/printing/kitchenRouting';
import { lineKey } from '../lib/variants';
import { useKdsStore } from '../stores/kdsStore';
import { useProductStore } from '../stores/productStore';
import { useSettingsStore } from '../stores/settingsStore';

/** What the kitchen is asked to make, and for whom. */
export interface KitchenOrder {
  /** What the ticket is called: the sale's number, or the table it goes to. */
  orderNumber: string;
  saleId?: string;
  items: OrderItem[];
  customerName?: string | null;
  serverName?: string | null;
}

/**
 * Whether an order gets a ticket: only with the kitchen module on AND kitchen stations set up. Otherwise a shop
 * with no kitchen — a retail counter selling clothing — would pile up a ticket for every sale it ever rang up,
 * also one that still has stations left over from an earlier configuration.
 */
export function hasKitchen(): boolean {
  const { kitchenStations, businessProfile } = useSettingsStore.getState();
  return isModuleEnabled(businessProfile, 'kitchen') && kitchenStations.length > 0;
}

/**
 * Puts a ticket on the kitchen screen, in a shop that has a kitchen.
 *
 * Items carry the station that routeKitchenTickets gives them, so that the screen's station filter has something
 * to go by. A ticket that cannot be made never stops the sale it belongs to.
 */
export function sendToKitchen(order: KitchenOrder): void {
  if (!hasKitchen() || order.items.length === 0) return;
  const { kitchenStations } = useSettingsStore.getState();
  try {
    const categories = new Map(
      useProductStore.getState().products.map((product) => [product.id, product.category]),
    );
    const stationOfItem = new Map<string, { id: string; name: string }>();
    for (const ticket of routeKitchenTickets(order, kitchenStations, (id) => categories.get(id))) {
      for (const item of ticket.items) {
        const key = lineKey(item.productId, item.variantId);
        if (!stationOfItem.has(key)) {
          stationOfItem.set(key, { id: ticket.station.id, name: ticket.station.name });
        }
      }
    }
    useKdsStore.getState().addTicket({
      orderNumber: order.orderNumber,
      saleId: order.saleId,
      orderType: 'dine_in',
      customerName: order.customerName || undefined,
      serverName: order.serverName || undefined,
      items: order.items.map((item) => {
        const station = stationOfItem.get(lineKey(item.productId, item.variantId));
        return {
          productId: item.productId,
          productName: item.productName,
          variantName: item.variantName,
          modifiers: item.modifiers,
          quantity: item.quantity,
          stationId: station?.id,
          stationName: station?.name,
        };
      }),
    });
  } catch (err) {
    console.error('Failed to create KDS ticket:', err);
  }
}

/** Lines as they were kept on a tab, in the shape of a sale's. */
export const asOrderItems = (items: HeldOrderItem[]): OrderItem[] =>
  items.map((item) => ({ ...item, total: item.price * item.quantity }));

/**
 * The newest round of a tab, dressed as the sale that the kitchen's printer knows how to print. It is never
 * recorded as one: the tab becomes a sale when it is paid.
 */
export function roundForPrinting(tab: Tab): SaleTransaction {
  const round = tab.rounds[tab.rounds.length - 1];
  return {
    id: `${tab.label} · ${tab.rounds.length}`,
    date: round.createdAt,
    items: asOrderItems(round.items),
    subtotal: 0,
    discount: 0,
    discountType: 'none',
    discountValue: 0,
    tax: 0,
    total: 0,
    paymentMethod: 'cash',
    customerId: tab.customerId,
    customerName: tab.customerName,
    operatorName: round.addedBy,
    status: 'completed',
  };
}
