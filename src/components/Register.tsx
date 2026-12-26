import React, { useState, useMemo, useCallback, useEffect, useRef, lazy, Suspense } from 'react';
import {
  CreditCard,
  Banknote,
  Smartphone,
  Gift,
  Printer,
  ScanLine,
  Share2,
  Mail,
  ChefHat,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WINDOW } from '../lib/motion';
import { DirectPaymentMethod, SaleTransaction, HeldOrder, Payment, Tab } from '../types';
import ProductGrid from './ProductGrid';
import CartPanel from './CartPanel';
import { useRegisterCart, type RegisterCartLine } from './register/useRegisterCart';
import { SaleDonePanel } from './register/SaleDonePanel';
import { PrintFailedNote } from './PrintFailedNote';
import { rebuildCart, restoreDiscount, snapshotCart } from './register/restoreSale';
import { readOpenSale } from './register/openSale';
const TabsModal = lazy(() =>
  import('./register/TabsModal').then(({ TabsModal }) => ({ default: TabsModal })),
);
const HeldOrdersModal = lazy(() =>
  import('./register/HeldOrdersModal').then(({ HeldOrdersModal }) => ({
    default: HeldOrdersModal,
  })),
);
const AddCustomerModal = lazy(() =>
  import('./register/AddCustomerModal').then(({ AddCustomerModal }) => ({
    default: AddCustomerModal,
  })),
);
const PaymentModal = lazy(() =>
  import('./register/PaymentModal').then(({ PaymentModal }) => ({ default: PaymentModal })),
);
import { useProductStore } from '../stores/productStore';
import { availableStock, variantLabel, variantPrice } from '../lib/variants';
import { useCustomerStore } from '../stores/customerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useAuthStore } from '../stores/authStore';
import { useTabStore } from '../stores/tabStore';
import { useTableStore } from '../stores/tableStore';
import { calculateModifierPriceDelta } from '../lib/modifiers';
import { isTabEmpty, tabTotal } from '../lib/tabs';
import { useHeldOrderStore } from '../stores/heldOrderStore';
import { useSaleStore } from '../stores/saleStore';
import { usePrintFailureStore, type Printout } from '../stores/printFailureStore';
import { useDialogStore } from '../stores/dialogStore';
import { useShiftStore } from '../stores/shiftStore';
import type { CheckoutRequest } from '../lib/checkout';
import { addRound, addToTable, commitSale, roundForPrinting, settleTab } from '../services';
import {
  printReceipt,
  printKitchenTickets,
  openCashDrawer,
  HardwarePrintOutcome,
} from '../lib/printing/hardwarePrint';
import { printFailureMessage } from '../lib/printing/outcomeMessage';
import { shareReceipt, emailReceipt } from '../lib/digitalReceipt';
import { useBarcodeScanner } from '../lib/useBarcodeScanner';
import { useModalA11y } from '../lib/useModalA11y';
import { useStoresReady } from '../lib/useStoresReady';
import { useTranslation } from 'react-i18next';
import { askConfirmation, askText, notify } from '../lib/utils/ui';
import { broadcastCfdUpdate } from '../lib/cfdChannel';
import { playErrorSound, playSuccessChime } from '../lib/audioFeedback';
import { cartLineKey } from './register/useRegisterCart';

import { useMoney } from '../lib/useMoney';
import { isModuleEnabled } from '../lib/businessProfile';
import { showTime } from '../lib/formatDate';
import { saleLabel } from '../lib/saleLabel';
/**
 * What one unit of a cart line costs the customer: the product's (or variant's)
 * price plus whatever the chosen modifiers add. This is the price the cart bills
 * with, so anything that shows a line to the customer must use it too.
 */
const lineUnitPrice = (line: Pick<RegisterCartLine, 'product' | 'variant' | 'modifiers'>): number =>
  variantPrice(line.product, line.variant) + calculateModifierPriceDelta(line.modifiers);

/** What the open sale is rebuilt from. Without the catalogue every one of its lines would look discontinued. */
const SALE_STORES = [useSaleStore, useProductStore, useCustomerStore, useTabStore, useTableStore];

interface RegisterProps {
  /** A table's bill to open the payment window on, as when Pay is pressed on the Tables screen. */
  /** Opens the screen where products are added, for whoever may. */
  onAddProducts?: () => void;
  billToPay?: string | null;
  onBillOpened?: () => void;
}

/** The register, once this terminal's saved data is here to rebuild an open sale from. */
export default function Register(props: RegisterProps) {
  const ready = useStoresReady(SALE_STORES);
  return ready ? <RegisterScreen {...props} /> : null;
}

/**
 * The register screen: product grid, cart, discounts, held orders, and the
 * checkout flow through payment to receipt. The app's primary screen.
 */
function RegisterScreen({ billToPay, onBillOpened, onAddProducts }: RegisterProps) {
  const { round: roundAmt, amount: fmtAmount, digits: moneyDigits } = useMoney();

  const { t } = useTranslation();
  const customers = useCustomerStore((s) => s.customers);
  const handleAddCustomer = useCustomerStore((s) => s.handleAddCustomer);
  const settings = useSettingsStore((s) => s.settings);
  const printerConfig = useSettingsStore((s) => s.printerConfig);
  const scannerConfig = useSettingsStore((s) => s.scannerConfig);
  const emailTemplate = useSettingsStore((s) => s.emailTemplate);
  const kitchenStations = useSettingsStore((s) => s.kitchenStations);
  // Kitchen tickets are a restaurant module: a retail terminal never prints one.
  const kitchenEnabled = useSettingsStore((s) => isModuleEnabled(s.businessProfile, 'kitchen'));
  const receiptLayout = useSettingsStore((s) => s.receiptLayout);
  const kitchenLayout = useSettingsStore((s) => s.kitchenLayout);
  const currentUser = useAuthStore((s) => s.currentUser);
  const heldOrders = useHeldOrderStore((s) => s.heldOrders);
  const holdOrder = useHeldOrderStore((s) => s.holdOrder);
  const tabs = useTabStore((s) => s.tabs);
  const removeHeldOrder = useHeldOrderStore((s) => s.removeHeldOrder);
  const currentShiftId = useShiftStore((s) => s.currentShiftId);
  const tablesEnabled = useSettingsStore((s) => isModuleEnabled(s.businessProfile, 'tables'));
  // The table this order is for: what is rung up goes on its bill rather than being paid here.
  const servingTable = useTableStore((s) =>
    tablesEnabled ? (s.tables.find((table) => table.id === s.servingTableId) ?? null) : null,
  );
  const serveTable = useTableStore((s) => s.serveTable);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // The tab currently being paid for. When set, the payment modal is settling a
  // bill rather than ringing up the cart, and completion routes through
  // settleTab — which reads the tab's own lines, not the cart's.
  const [settlingTab, setSettlingTab] = useState<Tab | null>(
    () => tabs.find((tab) => tab.id === billToPay && tab.status === 'open') ?? null,
  );
  useEffect(() => {
    if (billToPay) onBillOpened?.();
  }, [billToPay, onBillOpened]);
  // What the payment modal has to cover when it is settling a tab: that tab's own
  // bill, not the cart (which may already hold the next table's order).
  const settlingTotal = settlingTab ? tabTotal(settlingTab, settings) : undefined;
  // The sale this terminal still had under way when another screen opened, the till locked or the app closed.
  const [openedSale] = useState(readOpenSale);
  const {
    cart,
    replaceCart,
    selectedCustomerId,
    setSelectedCustomerId,
    discountType,
    setDiscountType,
    discountInput,
    setDiscountInput,
    loyaltyPointsToUse,
    setLoyaltyPointsToUse,
    showPromoInput,
    setShowPromoInput,
    cartItems,
    discountValue,
    subtotal,
    discountAmount,
    taxAmount,
    totalAmount,
    addToCart,
    updateCartQty,
    removeFromCart,
    clearCart,
    emptyCart,
    removed,
    undoRemove,
  } = useRegisterCart(settings, openedSale);
  // The one amount a payment must cover: the settled tab's bill, else the cart.
  const payableTotal = settlingTotal ?? totalAmount;
  const [checkoutModalOpen, setCheckoutModalOpen] = useState<boolean>(settlingTab !== null);
  const [addCustomerOpen, setAddCustomerOpen] = useState<boolean>(false);
  // The sale just made. It stands where the cart does until the next one begins, so the change is there to be
  // read for as long as it takes to count out.
  const [finishedSale, setFinishedSale] = useState<SaleTransaction | null>(null);
  const printFailure = usePrintFailureStore((s) => s.failure);
  const reportPrintFailure = usePrintFailureStore((s) => s.report);
  const reportPrinted = usePrintFailureStore((s) => s.printed);
  const clearPrintFailure = usePrintFailureStore((s) => s.clear);

  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');

  const lastPaymentMethod = useSettingsStore((s) => s.lastPaymentMethod);
  const setLastPaymentMethod = useSettingsStore((s) => s.setLastPaymentMethod);
  const [paymentMethod, setPaymentMethod] = useState<DirectPaymentMethod>(lastPaymentMethod);
  const [cashPaidText, setCashPaidText] = useState<string>('');

  const [splitMode, setSplitMode] = useState(false);
  const [splitPayments, setSplitPayments] = useState<Payment[]>([]);

  const [heldModalOpen, setHeldModalOpen] = useState(false);
  const [tabsModalOpen, setTabsModalOpen] = useState(false);
  // One clock for the tab list's age column, ticking only while it is open.
  const [tabsNow, setTabsNow] = useState(() => Date.now());
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const heldModalRef = useModalA11y(heldModalOpen, () => setHeldModalOpen(false));
  const tabsModalRef = useModalA11y(tabsModalOpen, () => setTabsModalOpen(false));
  /** Opens the payment window: on the tab given, or on the cart. */
  const openPayment = useCallback(
    (tab: Tab | null) => {
      setSettlingTab(tab);
      setPaymentMethod(lastPaymentMethod);
      setCashPaidText('');
      setSplitMode(false);
      setSplitPayments([]);
      setCheckoutModalOpen(true);
    },
    [lastPaymentMethod],
  );
  // The second half of a double tap on Complete Order would land on the product behind it, and begin a sale
  // nobody asked for in place of the change to hand back.
  const [ignoresTaps, setIgnoresTaps] = useState(false);
  useEffect(() => {
    if (!ignoresTaps) return;
    const timer = setTimeout(() => setIgnoresTaps(false), 500);
    return () => clearTimeout(timer);
  }, [ignoresTaps]);
  // The one way out without paying, Escape included. A tab left behind here would be settled by the next
  // ordinary checkout, in place of the cart.
  const closePayment = useCallback(() => {
    setCheckoutModalOpen(false);
    setSettlingTab(null);
    setIgnoresTaps(true);
  }, []);
  const checkoutModalRef = useModalA11y(checkoutModalOpen, closePayment);
  const addCustomerModalRef = useModalA11y(addCustomerOpen, () => setAddCustomerOpen(false));

  const activeCustomer = useMemo(
    () => customers.find((customer) => customer.id === selectedCustomerId) || null,
    [customers, selectedCustomerId],
  );

  // Says what changed about a sale that was brought back, and asks an operator who did not start it what to do
  // with it. Once only: the answer settles it, and a second question would be about their own sale.
  const saleAnnounced = useRef(false);
  useEffect(() => {
    if (saleAnnounced.current) return;
    saleAnnounced.current = true;
    const { leftBy, changed, pointsReduced, loyaltyPointsToUse: pointsLeft } = openedSale;
    if (changed.length > 0) {
      notify(t('register.saleChanged', { items: changed.join(', ') }), 'error');
    }
    if (pointsReduced) {
      notify(
        t('register.heldPointsAdjusted', {
          points: t('register.pointsCount', { count: pointsLeft }),
        }),
      );
    }
    if (!leftBy || !currentUser) return;
    void (async () => {
      const keepsGoing = await askConfirmation(
        t('register.saleLeftOpen', { name: leftBy.name || t('register.anotherOperator') }),
        { confirm: t('register.continueSale'), cancel: t('register.putOnHold') },
      );
      const { sale, claimSale } = useSaleStore.getState();
      if (keepsGoing) {
        claimSale({ id: currentUser.id, name: currentUser.name });
        return;
      }
      if (!sale || sale.items.length === 0) return;
      const { operator, ...order } = sale;
      const label = [operator?.name, showTime(new Date())].filter(Boolean).join(' · ');
      holdOrder({ ...order, label, operatorName: operator?.name ?? null });
      clearCart();
      notify(t('register.saleHeld', { label }));
    })();
  }, [openedSale, currentUser, holdOrder, clearCart, t]);

  // Mirror the sale onto the customer-facing display (see src/lib/cfdChannel and
  // the ?display=customer entry point in main.tsx). Nothing published this
  // before, so the display subscribed to a channel no one wrote to and sat on
  // its idle screen through every transaction.
  //
  // The payload is display-only by construction: line names, quantities and
  // money. No cost, no stock, no customer record — the screen faces the shop.
  useEffect(() => {
    broadcastCfdUpdate({
      status: finishedSale
        ? 'completed'
        : checkoutModalOpen
          ? 'paying'
          : cart.length > 0
            ? 'scanning'
            : 'idle',
      storeName: settings.storeName,
      currency: settings.currency,
      digits: moneyDigits,
      items: cart.map((line) => ({
        id: cartLineKey(line),
        name: line.product.name,
        variantName: line.variant ? variantLabel(line.product, line.variant) : undefined,
        modifiers: line.modifiers?.map((m) => m.optionName),
        quantity: line.quantity,
        // The same unit price the cart charges: base (or variant) price PLUS the
        // chosen modifiers. Without the modifiers the display's lines stopped
        // adding up to its own subtotal whenever an add-on had a price.
        unitPrice: lineUnitPrice(line),
        totalPrice: roundAmt(lineUnitPrice(line) * line.quantity),
      })),
      subtotal,
      discount: discountAmount,
      tax: taxAmount,
      total: finishedSale?.total ?? totalAmount,
      paidAmount: finishedSale?.cashPaid,
      changeDue: finishedSale?.cashChange,
      paymentMethod: finishedSale?.paymentMethod ?? paymentMethod,
      orderNumber: finishedSale ? saleLabel(finishedSale) : undefined,
    });
  }, [
    cart,
    subtotal,
    discountAmount,
    taxAmount,
    totalAmount,
    settings.storeName,
    settings.currency,
    moneyDigits,
    roundAmt,
    checkoutModalOpen,
    finishedSale,
    paymentMethod,
  ]);

  /** Puts an item in the cart. The first one after a payment begins the next sale. */
  const addItem = useCallback<typeof addToCart>(
    (...item) => {
      setFinishedSale(null);
      addToCart(...item);
    },
    [addToCart],
  );

  // Barcode scan: match an exact SKU and add it, with brief feedback.
  //
  // Variant SKUs are matched too, and matched FIRST: on a varianted product the
  // scanned code identifies one combination, and adding the parent instead
  // would put an unpriced, uncounted line on the sale. A scan is also the one
  // add that skips the picker — the operator has already chosen, physically.
  const handleScan = useCallback(
    (code: string) => {
      const norm = code.trim().toLowerCase();
      const { products } = useProductStore.getState();
      let product = products.find((p) =>
        (p.variants ?? []).some((variant) => variant.sku.toLowerCase() === norm),
      );
      const variant = product?.variants?.find((v) => v.sku.toLowerCase() === norm);
      if (!product) product = products.find((p) => p.sku.toLowerCase() === norm);

      if (!product) {
        playErrorSound();
        setScanFeedback({ ok: false, text: t('register.scanNotFound', { code }) });
        return;
      }
      const label = variant ? variantLabel(product, variant) : '';
      const name = label ? `${product.name} — ${label}` : product.name;
      if (availableStock(product, variant?.id) <= 0) {
        playErrorSound();
        setScanFeedback({ ok: false, text: `${name} — ${t('register.outOfStock')}` });
        return;
      }
      addItem(product, variant);
      setScanFeedback({ ok: true, text: name });
    },
    [addItem, t],
  );

  // A code scanned while the till is asking something would be added behind the question.
  const isAsking = useDialogStore((s) => s.queue.length > 0);

  useBarcodeScanner({
    onScan: handleScan,
    enabled:
      scannerConfig.enabled &&
      !isAsking &&
      !checkoutModalOpen &&
      !addCustomerOpen &&
      !heldModalOpen &&
      !tabsModalOpen,
    minLength: scannerConfig.minLength,
    maxInterKeyMs: scannerConfig.maxInterKeyMs,
  });

  useEffect(() => {
    if (!scanFeedback) return;
    const timer = setTimeout(() => setScanFeedback(null), 1800);
    return () => clearTimeout(timer);
  }, [scanFeedback]);

  const handleHoldOrder = useCallback(async () => {
    if (cart.length === 0) return;
    const label = (await askText(t('register.holdLabelPrompt'), showTime(new Date())))?.trim();
    if (label === undefined || label === null) return; // cancelled
    holdOrder({
      label: label || showTime(new Date()),
      items: snapshotCart(cart),
      customerId: selectedCustomerId,
      discountType,
      discountInput,
      loyaltyPointsToUse,
      operatorName: currentUser?.name ?? null,
    });
    clearCart();
    serveTable(null);
  }, [
    cart,
    selectedCustomerId,
    discountType,
    discountInput,
    loyaltyPointsToUse,
    currentUser,
    holdOrder,
    clearCart,
    serveTable,
    t,
  ]);

  const resumeHeldOrder = useCallback(
    async (order: HeldOrder) => {
      if (cart.length > 0 && !(await askConfirmation(t('register.resumeReplaceWarning')))) return;
      // Rebuild the cart from the current catalog so prices/stock are live; drop
      // any line whose product no longer exists.
      const { cart: rebuilt, restocked: adjustedItems } = rebuildCart(
        order.items,
        useProductStore.getState().products,
      );
      if (adjustedItems.length > 0) {
        setScanFeedback({
          ok: false,
          text: t('register.heldOrderAdjusted', { items: adjustedItems.join(', ') }),
        });
      }
      replaceCart(rebuilt);
      const discount = restoreDiscount(order, useCustomerStore.getState().customers);
      if (discount.pointsReduced) {
        notify(
          t('register.heldPointsAdjusted', {
            points: t('register.pointsCount', { count: discount.loyaltyPointsToUse }),
          }),
        );
      }
      setSelectedCustomerId(discount.customerId);
      setDiscountType(discount.discountType);
      setDiscountInput(discount.discountInput);
      setLoyaltyPointsToUse(discount.loyaltyPointsToUse);
      setShowPromoInput(false);
      removeHeldOrder(order.id);
      setHeldModalOpen(false);
    },
    [
      cart,
      removeHeldOrder,
      t,
      replaceCart,
      setSelectedCustomerId,
      setDiscountType,
      setDiscountInput,
      setLoyaltyPointsToUse,
      setShowPromoInput,
    ],
  );

  const handleAddNewCustomer = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (!custName.trim()) return;
      const newCust = handleAddCustomer(custName, custPhone, custEmail);
      setSelectedCustomerId(newCust.id);
      setCustName('');
      setCustPhone('');
      setCustEmail('');
      setAddCustomerOpen(false);
    },
    [custName, custPhone, custEmail, handleAddCustomer, setSelectedCustomerId],
  );

  /** Starts settlement: the payment modal now pays off this tab, not the cart. */
  const handleSettleTab = useCallback(
    (tab: Tab) => {
      setTabsModalOpen(false);
      openPayment(tab);
    },
    [openPayment],
  );

  const handleDiscardTab = useCallback(
    async (tab: Tab) => {
      // Discarding a tab that has rounds on it throws away a bill, so the
      // confirmation says how much is being written off rather than asking a
      // generic "are you sure".
      const total = tabTotal(tab, settings);
      const message = isTabEmpty(tab)
        ? t('register.discardEmptyTabConfirm', { label: tab.label })
        : t('register.discardTabConfirm', {
            label: tab.label,
            amount: `${settings.currency}${fmtAmount(total)}`,
          });
      if (!(await askConfirmation(message))) return;
      useTabStore.getState().discardTab(tab.id);
    },
    [settings, t, fmtAmount],
  );

  // Ticks the tab list's age column, and only while that list is on screen.
  // The opening click seeds the clock (see onOpenTabs), so this effect owns the
  // interval and nothing else.
  useEffect(() => {
    if (!tabsModalOpen) return;
    const timer = setInterval(() => setTabsNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [tabsModalOpen]);

  const handleCheckoutClick = useCallback(() => {
    if (cart.length > 0) openPayment(null);
  }, [cart, openPayment]);

  const splitPaidTotal = useMemo(
    () => splitPayments.reduce((s, p) => s + (p.amount || 0), 0),
    [splitPayments],
  );
  const splitRemaining = roundAmt(payableTotal - splitPaidTotal);

  const addSplitPayment = useCallback(() => {
    const remaining = Math.max(0, splitRemaining);
    setSplitPayments((prev) => [...prev, { method: 'cash', amount: roundAmt(remaining) }]);
  }, [splitRemaining, roundAmt]);
  const updateSplitPayment = useCallback(
    (idx: number, patch: Partial<Payment>) =>
      setSplitPayments((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p))),
    [],
  );
  const removeSplitPayment = useCallback(
    (idx: number) => setSplitPayments((prev) => prev.filter((_, i) => i !== idx)),
    [],
  );

  // A print outlives this screen: by the time a printer gives up, another one may be open.
  const isOnScreen = useRef(false);
  useEffect(() => {
    isOnScreen.current = true;
    return () => {
      isOnScreen.current = false;
    };
  }, []);

  /**
   * Prints one document of a sale. A failure waits beside the sale, or in the cart once the next one has
   * begun; on another screen it is also said in passing.
   */
  const printDocument = useCallback(
    async (sale: SaleTransaction, printout: Printout, opensDrawer = false) => {
      let outcome: HardwarePrintOutcome = 'error';
      try {
        if (printout === 'receipt') {
          outcome = await printReceipt(sale, settings, printerConfig, opensDrawer, receiptLayout);
        } else {
          // One lookup table, rather than a search through the catalogue for every line of the ticket.
          const categories = new Map(
            useProductStore.getState().products.map((product) => [product.id, product.category]),
          );
          outcome = await printKitchenTickets(
            sale,
            settings,
            printerConfig,
            kitchenStations,
            (productId) => categories.get(productId),
            kitchenLayout,
          );
        }
      } catch (err) {
        console.error(`Printing failed (${printout}):`, err);
      }
      const message = printFailureMessage(outcome, printerConfig.type, t);
      if (!message) {
        reportPrinted(sale.id, printout);
        return;
      }
      reportPrintFailure(sale, printout, message);
      if (!isOnScreen.current) notify(message, 'error');
    },
    [
      settings,
      printerConfig,
      receiptLayout,
      kitchenStations,
      kitchenLayout,
      reportPrintFailure,
      reportPrinted,
      t,
    ],
  );

  /** The cart as tab-round lines: the same snapshot shape a held order stores. */
  const cartAsRoundItems = useCallback(
    () =>
      // A round is billed from what it stores, so its price includes the add-ons; a held cart adds them again.
      snapshotCart(cart).map((item) => ({
        ...item,
        price: item.price + calculateModifierPriceDelta(item.modifiers),
      })),
    [cart],
  );

  /** The cart has become the newest round of a tab. The kitchen's paper goes out now, not when it is paid. */
  const roundAdded = useCallback(
    (tab: Tab, message: string) => {
      clearCart();
      serveTable(null);
      notify(message);
      if (kitchenEnabled && printerConfig.kitchenTicketOnCheckout) {
        void printDocument(roundForPrinting(tab), 'kitchen');
      }
    },
    [clearCart, serveTable, kitchenEnabled, printerConfig, printDocument],
  );

  /** Opens a new tab carrying whatever is in the cart as its first round. */
  const handleOpenTab = useCallback(async () => {
    if (cart.length === 0) return;
    const label = (await askText(t('register.tabLabelPrompt'), showTime(new Date())))?.trim();
    if (label === undefined || label === null) return; // cancelled
    const { id } = useTabStore.getState().openTab({
      label: label || showTime(new Date()),
      customerId: selectedCustomerId,
      customerName: activeCustomer?.name ?? null,
      openedBy: currentUser?.name ?? null,
    });
    const tab = addRound(id, cartAsRoundItems(), currentUser?.name);
    if (tab) roundAdded(tab, t('register.tabOpened', { label: tab.label }));
  }, [cart, selectedCustomerId, activeCustomer, currentUser, cartAsRoundItems, roundAdded, t]);

  /** Adds the cart to an existing tab as its next round. */
  const handleAddRound = useCallback(
    (tab: Tab) => {
      if (cart.length === 0) return;
      const updated = addRound(tab.id, cartAsRoundItems(), currentUser?.name);
      if (!updated) {
        notify(t('register.tabRoundRefused'), 'error');
        return;
      }
      roundAdded(updated, t('register.tabRoundAdded', { label: tab.label }));
    },
    [cart, currentUser, cartAsRoundItems, roundAdded, t],
  );

  /** Puts the cart on the bill of the table it was rung up for. */
  const handleAddToTable = useCallback(async () => {
    if (!servingTable || cart.length === 0) return;
    // A bill is paid at its full total, so a discount given here would be lost without a word.
    if (discountType !== 'none' && !(await askConfirmation(t('register.billTakesNoDiscount')))) {
      return;
    }
    const tab = addToTable(servingTable, cartAsRoundItems(), {
      addedBy: currentUser?.name ?? null,
      customer: activeCustomer,
    });
    if (tab) roundAdded(tab, t('register.addedToBill', { name: servingTable.name }));
  }, [
    servingTable,
    cart,
    discountType,
    activeCustomer,
    currentUser,
    cartAsRoundItems,
    roundAdded,
    t,
  ]);

  const handlePrintAgain = useCallback(async () => {
    if (!printFailure) return;
    clearPrintFailure();
    // One after the other: they may share a printer.
    for (const printout of printFailure.printouts) {
      await printDocument(printFailure.sale, printout);
    }
  }, [printFailure, clearPrintFailure, printDocument]);

  const handleCompletePayment = useCallback(() => {
    // Two ways in, one way out. Settling a tab reads the tab's own lines rather
    // than the cart — the cart may hold the NEXT table's order by now — but
    // both paths end in commitSale, so stock, loyalty, the KDS ticket and the
    // cloud push behave identically either way.
    const result = settlingTab
      ? settleTab({
          tabId: settlingTab.id,
          paymentMethod,
          splitMode,
          splitPayments,
          cashPaidText,
          currentUser,
          currentShiftId,
          settings,
        })
      : // Carries the cart and the discount the operator chose, not the totals
        // on screen: buildSaleTransaction recomputes the money it persists.
        commitSale({
          cartItems,
          discountType,
          discountValue,
          paymentMethod,
          splitMode,
          splitPayments,
          cashPaidText,
          selectedCustomerId,
          activeCustomerName: activeCustomer?.name || null,
          currentUser,
          currentShiftId,
          settings,
        } satisfies CheckoutRequest);

    if (!result.success) {
      // Refusals unique to settlement. The tab stays open in every one of them,
      // so the operator can fix the cause and settle again.
      if (result.error === 'unknown-tab' || result.error === 'already-settled') {
        notify(t('register.tabGone'), 'error');
        closePayment();
        return;
      }
      if (result.error === 'empty-tab') {
        notify(t('register.tabEmpty'), 'error');
        return;
      }
    }
    if (!result.success) {
      if (result.error === 'invalid-quantity') notify(t('register.invalidQuantity'), 'error');
      else if (result.error === 'split-incomplete') notify(t('register.splitIncomplete'), 'error');
      else if (result.error === 'split-non-cash-overpay')
        notify(t('register.splitNonCashOverpay'), 'error');
      else if (result.error === 'insufficient-cash')
        notify(t('register.insufficientCash'), 'error');
      else if (result.error === 'insufficient-points') {
        notify(t('register.insufficientPoints'), 'error');
      } else if (result.error === 'insufficient-stock' || result.error === 'product-unavailable') {
        // Name the lines, because the fix is per-line: the cart was capped
        // against stock read when each item went in, and something has sold or
        // removed those units since — usually another till.
        const items = (result.shortfalls ?? [])
          .map((short) => `${short.productName} (${short.available}/${short.requested})`)
          .join(', ');
        notify(
          t(
            result.error === 'product-unavailable'
              ? 'register.productUnavailable'
              : 'register.insufficientStock',
            { items },
          ),
          'error',
        );
      }
      return;
    }

    const { transaction, isCashSale, kitchenItems } = result.sale;

    playSuccessChime();
    if (!splitMode && transaction.paymentMethod === paymentMethod) {
      setLastPaymentMethod(paymentMethod);
    }
    setFinishedSale(transaction);
    closePayment();
    // A settled tab took its lines from the tab, not the cart, so there is
    // nothing to clear — and clearing would throw away the next order the
    // operator may already have started ringing up.
    if (!settlingTab) {
      clearCart();
      serveTable(null);
    }

    if (!printerConfig.autoPrintOnCheckout && isCashSale) openCashDrawer(printerConfig);

    // One checkout can produce two documents, and on most counters they leave
    // the same device — a single serial port, or one Windows spooler queue.
    // Started independently they interleave their byte streams and both come
    // out garbled, so the receipt is finished before the kitchen ticket begins.
    void (async () => {
      if (printerConfig.autoPrintOnCheckout) {
        await printDocument(transaction, 'receipt', isCashSale);
      }
      if (
        kitchenEnabled &&
        printerConfig.kitchenTicketOnCheckout &&
        // Every round of a tab was printed when it was ordered.
        kitchenItems.length > 0
      ) {
        await printDocument({ ...transaction, items: kitchenItems }, 'kitchen');
      }
    })();
  }, [
    settlingTab,
    cartItems,
    discountType,
    discountValue,
    paymentMethod,
    setLastPaymentMethod,
    splitMode,
    splitPayments,
    cashPaidText,
    selectedCustomerId,
    activeCustomer,
    currentUser,
    currentShiftId,
    settings,
    printerConfig,
    kitchenEnabled,
    clearCart,
    serveTable,
    closePayment,
    printDocument,
    t,
  ]);

  const paymentMethodsArray = useMemo(
    () =>
      [
        { id: 'card', label: t('register.payCard'), icon: CreditCard },
        { id: 'cash', label: t('register.payCash'), icon: Banknote },
        {
          id: 'mobile',
          label: t('register.payMobile'),
          icon: Smartphone,
        },
        { id: 'gift', label: t('register.payGift'), icon: Gift },
      ] as const,
    [t],
  );

  const addCustomerFieldsArray = useMemo(
    () => [
      {
        label: t('register.fullName'),
        type: 'text',
        value: custName,
        onChange: setCustName,
        placeholder: 'e.g. John Doe',
        required: true,
      },
      {
        label: t('register.phoneNumber'),
        type: 'tel',
        value: custPhone,
        onChange: setCustPhone,
        placeholder: 'e.g. 555-0100',
        required: false,
      },
      {
        label: t('register.emailAddress'),
        type: 'email',
        value: custEmail,
        onChange: setCustEmail,
        placeholder: 'e.g. john@example.com',
        required: false,
      },
    ],
    [t, custName, custPhone, custEmail],
  );

  const receiptActionsArray = useMemo(() => {
    if (!finishedSale) return [];
    return [
      {
        icon: Printer,
        label: t('register.print'),
        onClick: () => void printDocument(finishedSale, 'receipt'),
      },
      ...(kitchenEnabled
        ? [
            {
              icon: ChefHat,
              label: t('register.kitchen'),
              onClick: () => void printDocument(finishedSale, 'kitchen'),
            },
          ]
        : []),
      {
        icon: Share2,
        label: t('register.share'),
        onClick: async () => {
          const r = await shareReceipt(finishedSale, settings, printerConfig);
          if (r === 'copied') setScanFeedback({ ok: true, text: t('register.copied') });
        },
      },
      {
        icon: Mail,
        label: t('register.email'),
        onClick: () => {
          const email = customers.find((c) => c.id === finishedSale.customerId)?.email;
          emailReceipt(finishedSale, settings, email || undefined, emailTemplate, printerConfig);
        },
      },
    ];
  }, [
    t,
    printDocument,
    kitchenEnabled,
    finishedSale,
    settings,
    customers,
    emailTemplate,
    printerConfig,
  ]);

  return (
    <div id="register-root" className="app-canvas flex flex-1 h-full overflow-hidden">
      <ProductGrid
        selectedCategory={selectedCategory}
        setSelectedCategory={setSelectedCategory}
        cart={cart}
        addToCart={addItem}
        onAddProducts={onAddProducts}
      />
      {finishedSale ? (
        <SaleDonePanel
          sale={finishedSale}
          settings={settings}
          printerConfig={printerConfig}
          receiptLayout={receiptLayout}
          actions={receiptActionsArray}
          printFailure={printFailure?.sale.id === finishedSale.id ? printFailure.message : null}
          onPrintAgain={handlePrintAgain}
          onDismissFailure={clearPrintFailure}
          cartIsWaiting={cart.length > 0}
          onClose={() => setFinishedSale(null)}
        />
      ) : (
        <CartPanel
          cart={cart}
          updateCartQty={updateCartQty}
          removeFromCart={removeFromCart}
          emptyCart={emptyCart}
          removed={removed}
          undoRemove={undoRemove}
          activeCustomer={activeCustomer}
          selectedCustomerId={selectedCustomerId}
          setSelectedCustomerId={setSelectedCustomerId}
          setAddCustomerOpen={setAddCustomerOpen}
          discountType={discountType}
          setDiscountType={setDiscountType}
          discountInput={discountInput}
          setDiscountInput={setDiscountInput}
          loyaltyPointsToUse={loyaltyPointsToUse}
          setLoyaltyPointsToUse={setLoyaltyPointsToUse}
          showPromoInput={showPromoInput}
          setShowPromoInput={setShowPromoInput}
          subtotal={subtotal}
          discountAmount={discountAmount}
          taxAmount={taxAmount}
          totalAmount={totalAmount}
          handleCheckoutClick={handleCheckoutClick}
          onHoldOrder={handleHoldOrder}
          heldCount={heldOrders.length}
          onOpenHeldOrders={() => setHeldModalOpen(true)}
          openTabCount={tabs.filter((tab) => tab.status === 'open').length}
          onOpenTabs={() => {
            setTabsNow(Date.now());
            setTabsModalOpen(true);
          }}
          servingTable={servingTable?.name ?? null}
          onAddToTable={() => void handleAddToTable()}
          onStopServing={() => serveTable(null)}
          notice={
            printFailure && (
              <PrintFailedNote
                message={`${saleLabel(printFailure.sale)}: ${printFailure.message}`}
                onPrintAgain={handlePrintAgain}
                onDismiss={clearPrintFailure}
                className="mx-2.5 mb-2"
              />
            )
          }
        />
      )}

      {/* Barcode scan feedback toast */}
      <AnimatePresence>
        {scanFeedback && (
          <motion.div
            {...WINDOW}
            role="status"
            aria-live="polite"
            className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 px-4 py-2.5 rounded-card shadow-lg border text-xs font-medium ${
              scanFeedback.ok
                ? 'bg-card text-foreground border-border'
                : 'bg-bad text-bad-foreground border-bad'
            }`}
          >
            <ScanLine size={18} className="opacity-90" />
            <span>{scanFeedback.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {tabsModalOpen && (
        <Suspense fallback={null}>
          <TabsModal
            open
            dialogRef={tabsModalRef}
            tabs={tabs}
            settings={settings}
            cartCount={cart.reduce((sum, line) => sum + line.quantity, 0)}
            now={tabsNow}
            onClose={() => setTabsModalOpen(false)}
            onOpenTab={handleOpenTab}
            onAddRound={handleAddRound}
            onSettle={handleSettleTab}
            onDiscard={handleDiscardTab}
          />
        </Suspense>
      )}

      {heldModalOpen && (
        <Suspense fallback={null}>
          <HeldOrdersModal
            open
            dialogRef={heldModalRef}
            heldOrders={heldOrders}
            currency={settings.currency}
            onClose={() => setHeldModalOpen(false)}
            onResume={resumeHeldOrder}
            onRemove={async (id) => {
              if (await askConfirmation(t('register.deleteHeldConfirm'))) {
                removeHeldOrder(id);
              }
            }}
          />
        </Suspense>
      )}

      {checkoutModalOpen && (
        <Suspense fallback={null}>
          <PaymentModal
            open
            dialogRef={checkoutModalRef}
            totalAmount={payableTotal}
            paymentMethods={paymentMethodsArray}
            paymentMethod={paymentMethod}
            onSelectMethod={(method) => {
              setPaymentMethod(method);
              setSplitMode(false);
            }}
            splitMode={splitMode}
            onSplit={() => {
              setSplitMode(true);
              if (splitPayments.length === 0) {
                setSplitPayments([{ method: 'cash', amount: roundAmt(Math.max(0, payableTotal)) }]);
              }
            }}
            splitPayments={splitPayments}
            splitRemaining={splitRemaining}
            splitPaidTotal={splitPaidTotal}
            onAddSplit={addSplitPayment}
            onUpdateSplit={updateSplitPayment}
            onRemoveSplit={removeSplitPayment}
            cashPaidText={cashPaidText}
            onCashPaidChange={setCashPaidText}
            onComplete={handleCompletePayment}
            onClose={closePayment}
          />
        </Suspense>
      )}

      {ignoresTaps && <div aria-hidden="true" className="fixed inset-0 z-40" />}

      {addCustomerOpen && (
        <Suspense fallback={null}>
          <AddCustomerModal
            open
            dialogRef={addCustomerModalRef}
            fields={addCustomerFieldsArray}
            onSubmit={handleAddNewCustomer}
            onClose={() => setAddCustomerOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
