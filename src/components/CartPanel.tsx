import { useCallback, useMemo, memo, type ReactNode } from 'react';
import {
  User,
  Plus,
  Minus,
  Trash2,
  Tag,
  Percent,
  DollarSign,
  CreditCard,
  X,
  UserPlus,
  PauseCircle,
  Clock,
  Star,
  ShoppingCart,
  ChevronDown,
  Receipt,
  Undo2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Customer } from '../types';
import { useCustomerStore } from '../stores/customerStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useTranslation } from 'react-i18next';
import { safeImageUrl } from '../lib/imageUrl';
import { availableStock, variantImage, variantLabel, variantPrice } from '../lib/variants';
import { calculateModifierPriceDelta, formatModifierSummary } from '../lib/modifiers';
import { cartLineKey, type RegisterCartLine, type RemovedLines } from './register/useRegisterCart';

import { useMoney } from '../lib/useMoney';
interface CartPanelProps {
  cart: RegisterCartLine[];
  updateCartQty: (key: string, delta: number) => void;
  removeFromCart: (key: string) => void;
  emptyCart: () => void;
  removed: RemovedLines | null;
  undoRemove: () => void;
  activeCustomer: Customer | null;
  selectedCustomerId: string | null;
  setSelectedCustomerId: (id: string | null) => void;
  setAddCustomerOpen: (open: boolean) => void;
  discountType: 'none' | 'percentage' | 'fixed' | 'loyalty';
  setDiscountType: (type: 'none' | 'percentage' | 'fixed' | 'loyalty') => void;
  discountInput: string;
  setDiscountInput: (val: string) => void;
  loyaltyPointsToUse: number;
  setLoyaltyPointsToUse: (pts: number) => void;
  showPromoInput: boolean;
  setShowPromoInput: (show: boolean) => void;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  totalAmount: number;
  handleCheckoutClick: () => void;
  onHoldOrder: () => void;
  heldCount: number;
  onOpenHeldOrders: () => void;
  /** Tabs still owing money on this terminal. */
  openTabCount: number;
  onOpenTabs: () => void;
  /** The table this order is for. Its bill takes the order; nothing has to be paid here. */
  servingTable: string | null;
  onAddToTable: () => void;
  onStopServing: () => void;
  /** Something about an earlier sale that still needs the operator, such as a receipt that did not print. */
  notice?: ReactNode;
}

/**
 * The register's running order: line items and their quantities, the linked
 * customer, the discount in force, and the totals. Owns no cart state of its
 * own — every edit goes back to the register through a callback.
 */
const CartPanel = ({
  cart,
  updateCartQty,
  removeFromCart,
  emptyCart,
  removed,
  undoRemove,
  activeCustomer,
  selectedCustomerId,
  setSelectedCustomerId,
  setAddCustomerOpen,
  discountType,
  setDiscountType,
  discountInput,
  setDiscountInput,
  loyaltyPointsToUse,
  setLoyaltyPointsToUse,
  showPromoInput,
  setShowPromoInput,
  subtotal,
  discountAmount,
  taxAmount,
  totalAmount,
  handleCheckoutClick,
  onHoldOrder,
  heldCount,
  onOpenHeldOrders,
  openTabCount,
  onOpenTabs,
  servingTable,
  onAddToTable,
  onStopServing,
  notice,
}: CartPanelProps) => {
  const { amount: fmtAmount } = useMoney();

  const customers = useCustomerStore((s) => s.customers);
  const settings = useSettingsStore((s) => s.settings);
  const showProductImages = useSettingsStore((s) => s.showProductImages);
  const { t } = useTranslation();

  // Redemption is only meaningful when a point is worth something. Production
  // defaults ship loyaltyPointValue: 0, which made this divide by zero —
  // Infinity for a non-empty cart (offering a redemption worth $0.00) and NaN
  // for an empty one, which rendered as a literal "NaN pts" discount badge.
  const loyaltyEnabled = settings.loyaltyPointValue > 0;

  const applyLoyaltyPoints = useCallback(() => {
    if (!activeCustomer || !loyaltyEnabled) return;
    const maxPointsUse = Math.min(
      activeCustomer.points,
      Math.ceil(subtotal / settings.loyaltyPointValue),
    );
    setDiscountType('loyalty');
    setLoyaltyPointsToUse(maxPointsUse);
    setShowPromoInput(false);
  }, [
    activeCustomer,
    loyaltyEnabled,
    subtotal,
    settings.loyaltyPointValue,
    setDiscountType,
    setLoyaltyPointsToUse,
    setShowPromoInput,
  ]);

  const handleApplyPromoCode = useCallback(() => {
    const val = parseFloat(discountInput);
    if (!isNaN(val) && val > 0) {
      setShowPromoInput(false);
    }
  }, [discountInput, setShowPromoInput]);

  const loyaltySavings = useMemo(() => {
    if (!activeCustomer || !loyaltyEnabled) return 0;
    return Math.min(
      Math.min(activeCustomer.points, Math.ceil(subtotal / settings.loyaltyPointValue)) *
        settings.loyaltyPointValue,
      subtotal,
    );
  }, [activeCustomer, loyaltyEnabled, subtotal, settings.loyaltyPointValue]);

  return (
    <aside
      id="cart-section"
      aria-label={t('register.checkout')}
      className="app-panel flex flex-col h-full shrink-0 relative z-10 w-72 xl:w-[22.5rem] border-s border-border bg-card"
    >
      {servingTable && (
        <div
          id="serving-table"
          className="shrink-0 flex items-center justify-between gap-2 ps-3 pe-1 border-b border-border bg-primary/10 text-primary"
        >
          <span className="min-w-0 truncate text-sm font-semibold">
            {t('register.servingTable', { name: servingTable })}
          </span>
          <button
            onClick={onStopServing}
            aria-label={t('register.stopServing', { name: servingTable })}
            className="icon-btn text-primary hover:bg-primary/10"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── Customer Header ── */}
      <div id="cart-customer-header" className="shrink-0 p-3 border-b border-border">
        {activeCustomer ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center justify-between ps-2.5 rounded-card bg-muted/40 border border-border"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="size-7 rounded-control bg-secondary text-foreground flex items-center justify-center font-semibold text-xs shrink-0">
                <User size={13} />
              </div>
              <div className="min-w-0">
                <p className="text-foreground text-xs font-semibold truncate leading-tight">
                  {activeCustomer.name}
                </p>
                <div className="flex items-center gap-1 mt-0.5">
                  <Star size={9} className="text-muted-foreground fill-muted-foreground/30" />
                  <span className="text-xs text-muted-foreground font-medium">
                    {activeCustomer.points} {t('register.loyaltyPointsLabel')}
                  </span>
                </div>
              </div>
            </div>
            <button
              onClick={() => {
                setSelectedCustomerId(null);
                setDiscountType('none');
              }}
              aria-label={t('register.removeCustomer')}
              className="icon-btn hover:text-bad hover:bg-muted"
            >
              <X size={16} />
            </button>
          </motion.div>
        ) : (
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1">
              <select
                value={selectedCustomerId || ''}
                onChange={(e) => setSelectedCustomerId(e.target.value || null)}
                aria-label={t('register.chooseCustomer')}
                className="field w-full ps-2.5 pe-7"
              >
                <option value="">{t('register.walkIn')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={12}
                className="absolute end-2 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
              />
            </div>
            <button
              onClick={() => setAddCustomerOpen(true)}
              aria-label={t('register.newCustomer')}
              className="icon-btn border border-border bg-card hover:text-foreground hover:bg-muted"
            >
              <UserPlus size={16} />
            </button>
          </div>
        )}
      </div>

      {/* ── Cart Items ── */}
      <div id="cart-items-container" className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        <AnimatePresence initial={false}>
          {cart.length === 0 ? (
            <motion.div
              key="empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="h-full flex flex-col items-center justify-center text-center py-10"
            >
              <div className="size-12 rounded-card flex items-center justify-center mb-3 bg-muted/40 border border-border">
                <ShoppingCart size={20} className="text-muted-foreground" />
              </div>
              <p className="text-muted-foreground text-xs font-medium">{t('register.cartEmpty')}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{t('register.tapToAdd')}</p>
            </motion.div>
          ) : (
            cart.map((item) => {
              const key = cartLineKey(item);
              const label = item.variant ? variantLabel(item.product, item.variant) : '';
              const modDelta = calculateModifierPriceDelta(item.modifiers);
              const modSummary = formatModifierSummary(item.modifiers);
              const unitPrice = variantPrice(item.product, item.variant) + modDelta;
              const lineStock = availableStock(item.product, item.variant?.id);
              const displayName = label ? `${item.product.name} — ${label}` : item.product.name;
              const thumbnail = safeImageUrl(variantImage(item.product, item.variant));
              return (
                <motion.div
                  key={key}
                  layoutId={`cart-item-${key}`}
                  initial={{ opacity: 0, x: 12, height: 0 }}
                  animate={{ opacity: 1, x: 0, height: 'auto' }}
                  exit={{ opacity: 0, x: -12, height: 0 }}
                  transition={{ duration: 0.18 }}
                  className="p-2 ps-3 rounded-control bg-card border border-border"
                >
                  <div className="flex items-start gap-2">
                    {/* Product thumbnail */}
                    {showProductImages && thumbnail && (
                      <div className="size-10 rounded-control overflow-hidden shrink-0 bg-muted border border-border/50">
                        <img src={thumbnail} alt={displayName} className="size-full object-cover" />
                      </div>
                    )}

                    {/* Name + price */}
                    <div className="min-w-0 flex-1">
                      <p className="text-foreground text-base font-medium line-clamp-2 leading-snug">
                        {item.product.name}
                      </p>
                      {label && (
                        <p className="text-xs font-normal text-muted-foreground truncate leading-tight mt-0.5">
                          {label}
                        </p>
                      )}
                      {modSummary && (
                        <p className="text-xs text-muted-foreground truncate leading-tight mt-0.5">
                          +{modSummary}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 pe-1 num text-base font-semibold leading-snug whitespace-nowrap text-foreground">
                      {settings.currency}
                      {fmtAmount(unitPrice * item.quantity)}
                    </span>
                  </div>

                  {/* Quantity at the start and Remove at the far end, so that neither is hit for the other. */}
                  <div className="flex items-center gap-2 mt-1">
                    <div className="flex items-center rounded-control overflow-hidden border border-border bg-background">
                      <button
                        onClick={() => updateCartQty(key, -1)}
                        aria-label={`${t('register.decreaseQty')} — ${displayName}`}
                        className="icon-btn rounded-none text-foreground hover:bg-muted"
                      >
                        <Minus size={16} />
                      </button>
                      <span className="num text-base font-semibold text-foreground min-w-8 text-center">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() => updateCartQty(key, 1)}
                        disabled={item.quantity >= lineStock}
                        aria-label={`${t('register.increaseQty')} — ${displayName}`}
                        className="icon-btn rounded-none text-foreground hover:bg-muted disabled:opacity-25"
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                    {item.quantity > 1 && (
                      <span className="num text-xs text-muted-foreground whitespace-nowrap">
                        × {fmtAmount(unitPrice)}
                      </span>
                    )}
                    <button
                      onClick={() => removeFromCart(key)}
                      aria-label={`${t('register.removeFromCart')} — ${displayName}`}
                      className="icon-btn ms-auto hover:text-bad hover:bg-bad/10"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </motion.div>
              );
            })
          )}
        </AnimatePresence>
      </div>

      {notice}

      {/* A slip of the finger is taken back here, next to where it happened. The buttons below stay put. */}
      {removed && (
        <div
          role="status"
          className="shrink-0 mx-2.5 mb-2 flex items-center justify-between gap-2 ps-3 rounded-control bg-foreground text-background text-sm"
        >
          <span className="min-w-0 truncate">
            {removed.sale
              ? t('register.cartCleared')
              : t('register.lineRemoved', { name: removed.lines[0].product.name })}
          </span>
          <button
            id="undo-remove-btn"
            onClick={undoRemove}
            className="shrink-0 flex items-center gap-1.5 px-3 rounded-control font-semibold hover:bg-background/15"
          >
            <Undo2 size={16} className="rtl:-scale-x-100" />
            {t('register.undo')}
          </button>
        </div>
      )}

      {/* ── Discount Section ── */}
      <div
        id="cart-promos-box"
        className="empty:hidden shrink-0 px-3 py-2 space-y-1.5 border-t border-border"
      >
        {/* Loyalty points offer */}
        {loyaltyEnabled &&
          activeCustomer &&
          activeCustomer.points > 0 &&
          discountType !== 'loyalty' && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center justify-between p-2 rounded-control bg-muted/40 border border-border"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Star
                  size={12}
                  className="text-muted-foreground shrink-0 fill-muted-foreground/30"
                />
                <div className="min-w-0">
                  <p className="text-foreground text-xs font-medium leading-tight">
                    {t('register.loyaltyPointsAvail')}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {t('register.save')} {settings.currency}
                    {fmtAmount(loyaltySavings)}
                  </p>
                </div>
              </div>
              <button onClick={applyLoyaltyPoints} className="shrink-0 btn-primary">
                {t('register.apply')}
              </button>
            </motion.div>
          )}

        {/* Active discount badge */}
        {discountType !== 'none' && !showPromoInput && (
          <motion.div
            initial={{ scale: 0.96, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="flex items-center justify-between ps-2.5 rounded-control bg-muted/60 border border-border"
          >
            <span className="text-foreground text-xs font-medium flex items-center gap-1.5">
              <Tag size={11} className="text-muted-foreground" />
              {t('register.discount')}{' '}
              <strong className="font-semibold">
                {discountType === 'percentage'
                  ? `${discountInput}%`
                  : discountType === 'fixed'
                    ? `${settings.currency}${fmtAmount(parseFloat(discountInput) || 0)}`
                    : t('register.pointsCount', { count: loyaltyPointsToUse })}
              </strong>
            </span>
            <button
              onClick={() => {
                setDiscountType('none');
                setDiscountInput('');
                setLoyaltyPointsToUse(0);
              }}
              aria-label={t('register.removeDiscount')}
              className="icon-btn hover:text-foreground"
            >
              <X size={16} />
            </button>
          </motion.div>
        )}

        {/* Discount type buttons. A table's bill is paid at its full total, so an order for one has none. */}
        {(discountType === 'none' || showPromoInput) && !servingTable && (
          <div className="flex items-center gap-1.5">
            {!showPromoInput ? (
              <>
                <button
                  onClick={() => {
                    setDiscountType('percentage');
                    setShowPromoInput(true);
                  }}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-control text-xs font-medium transition-colors border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
                >
                  <Percent size={11} />
                  <span>{t('register.addPercent')}</span>
                </button>
                <button
                  onClick={() => {
                    setDiscountType('fixed');
                    setShowPromoInput(true);
                  }}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-control text-xs font-medium transition-colors border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
                >
                  <DollarSign size={11} />
                  {t('register.fixed')}
                </button>
              </>
            ) : (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="w-full flex items-center gap-1.5 p-1 rounded-control border border-border bg-card"
              >
                <input
                  type="number"
                  min="0"
                  placeholder={discountType === 'percentage' ? '0%' : fmtAmount(0)}
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  aria-label={t('register.discount').replace(':', '')}
                  className="min-w-0 flex-1 text-base bg-transparent px-2 focus:outline-none text-foreground placeholder:text-muted-foreground"
                  autoFocus
                />
                <button onClick={handleApplyPromoCode} className="px-2.5 shrink-0 btn-primary">
                  {t('register.apply')}
                </button>
                <button
                  onClick={() => {
                    setDiscountType('none');
                    setShowPromoInput(false);
                  }}
                  aria-label={t('register.cancelDiscount')}
                  className="icon-btn hover:text-foreground"
                >
                  <X size={16} />
                </button>
              </motion.div>
            )}
          </div>
        )}
      </div>

      {/* ── Pricing Summary ── */}
      <div
        id="cart-pricing-summary"
        className="shrink-0 px-3 pt-2.5 pb-3 space-y-3 border-t border-border"
      >
        <div className="space-y-1">
          <div className="flex justify-between text-muted-foreground text-xs">
            <span>{t('register.subtotal')}</span>
            <span className="num text-foreground font-medium">
              {settings.currency}
              {fmtAmount(subtotal)}
            </span>
          </div>
          {discountAmount > 0 && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              className="flex justify-between text-warn text-xs font-medium"
            >
              <span>{t('register.discount').replace(':', '')}</span>
              <span className="num">
                −{settings.currency}
                {fmtAmount(discountAmount)}
              </span>
            </motion.div>
          )}
          {taxAmount > 0 && (
            <div className="flex justify-between text-muted-foreground text-xs">
              <span>
                {t('register.tax')} ({settings.taxRate}%)
              </span>
              <span className="num text-foreground font-medium">
                {settings.currency}
                {fmtAmount(taxAmount)}
              </span>
            </div>
          )}

          <div
            className="flex justify-between items-center pt-2 border-t border-border"
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="text-foreground font-semibold text-sm">{t('register.total')}</span>
            <motion.span
              key={totalAmount}
              initial={{ scale: 1.05 }}
              animate={{ scale: 1 }}
              className="font-semibold text-xl text-foreground num"
            >
              {settings.currency}
              {fmtAmount(totalAmount)}
            </motion.span>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={emptyCart}
            disabled={cart.length === 0}
            aria-label={t('register.clearCart')}
            className="icon-btn h-main rounded-control disabled:opacity-30 border border-border bg-card hover:bg-muted hover:text-bad"
          >
            <Trash2 size={18} />
          </button>
          {servingTable ? (
            <>
              <button
                id="pay-now-btn"
                onClick={handleCheckoutClick}
                disabled={cart.length === 0}
                className="btn-secondary h-main px-2.5"
              >
                {t('register.payNow')}
              </button>
              <motion.button
                id="add-to-bill-btn"
                whileTap={{ scale: 0.98 }}
                onClick={onAddToTable}
                disabled={cart.length === 0}
                className="btn-primary btn-main px-2 flex-1"
              >
                {t('register.addToBill')}
              </motion.button>
            </>
          ) : (
            <>
              <button
                id="hold-order-btn"
                onClick={onHoldOrder}
                disabled={cart.length === 0}
                aria-label={t('register.holdOrder')}
                className="h-main px-2.5 rounded-control transition-colors disabled:opacity-30 flex items-center gap-1.5 border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <PauseCircle size={18} />
                <span className="text-sm font-medium hidden sm:inline">{t('register.hold')}</span>
              </button>
              <motion.button
                whileTap={{ scale: 0.98 }}
                onClick={handleCheckoutClick}
                disabled={cart.length === 0}
                className="btn-primary btn-main flex-1"
              >
                <CreditCard size={18} />
                <span>{t('register.checkout')}</span>
              </motion.button>
            </>
          )}
        </div>

        {/* Open tabs. Unlike held orders this is shown even at zero, because
            it is also how a tab is STARTED — and a control that only appears
            once one exists is a feature nobody discovers. */}
        <div className="flex gap-1.5">
          <motion.button
            id="open-tabs-btn"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={onOpenTabs}
            className="flex-1 flex items-center justify-center gap-1.5 px-1 text-xs font-medium rounded-control transition-colors border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            <Receipt size={12} />
            {openTabCount > 0
              ? t('register.openTabsCount', { count: openTabCount })
              : t('register.openTabs')}
          </motion.button>

          {/* Held orders */}
          {heldCount > 0 && (
            <motion.button
              id="open-held-orders-btn"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={onOpenHeldOrders}
              className="flex-1 flex items-center justify-center gap-1.5 px-1 text-xs font-medium rounded-control transition-colors border border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
            >
              <Clock size={12} />
              {t('register.resumeHeld', { count: heldCount })}
            </motion.button>
          )}
        </div>
      </div>
    </aside>
  );
};

export default memo(CartPanel);
