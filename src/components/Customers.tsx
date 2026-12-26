import React, { useState, useMemo } from 'react';
import {
  Users,
  Search,
  UserPlus,
  Edit2,
  Trash2,
  Phone,
  Mail,
  X,
  Check,
  ShoppingBag,
  AlertTriangle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Customer } from '../types';

import { useCustomerStore } from '../stores/customerStore';
import { useTransactionStore } from '../stores/transactionStore';
import {
  customerBook,
  customerStats,
  filterAndSortCustomers,
  type CustomerSort,
} from '../lib/customerStats';
import { saleLabel } from '../lib/saleLabel';
import { useSettingsStore } from '../stores/settingsStore';
import { syncToCloudIfEnabled } from '../lib/sync';
import { useModalA11y } from '../lib/useModalA11y';
import { useTranslation } from 'react-i18next';

import { useMoney } from '../lib/useMoney';
import { shortDate, showDate } from '../lib/formatDate';
import { CustomersGlance } from './customers/CustomersGlance';

/**
 * Customer book screen: search, add, edit and delete customers, and review
 * loyalty balances.
 */
export default function Customers() {
  const { amount: fmtAmount, digits } = useMoney();

  const { t } = useTranslation();
  const { customers, handleAddCustomer, handleUpdateCustomer, handleDeleteCustomer } =
    useCustomerStore();
  const { transactions } = useTransactionStore();
  const { settings } = useSettingsStore();

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<CustomerSort>('name');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);

  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);

  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPoints, setCustPoints] = useState('0');

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);

  const customerModalRef = useModalA11y(customerModalOpen, () => setCustomerModalOpen(false));
  const deleteModalRef = useModalA11y(deleteModalOpen, () => {
    setDeleteModalOpen(false);
    setCustomerToDelete(null);
  });

  const activeCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId],
  );

  const activeCustomerTransactions = useMemo(
    () =>
      selectedCustomerId ? transactions.filter((tx) => tx.customerId === selectedCustomerId) : [],
    [transactions, selectedCustomerId],
  );

  const activeCustomerStats = useMemo(
    () => customerStats(activeCustomerTransactions, digits),
    [activeCustomerTransactions, digits],
  );

  const book = useMemo(
    () => customerBook(customers, transactions, digits),
    [customers, transactions, digits],
  );

  const sortedAndFilteredCustomers = useMemo(
    () => filterAndSortCustomers(customers, searchQuery, sortBy, book),
    [customers, searchQuery, sortBy, book],
  );

  const handleOpenAddCustomer = () => {
    setEditingCustomer(null);
    setCustName('');
    setCustPhone('');
    setCustEmail('');
    setCustPoints('0');
    setCustomerModalOpen(true);
  };

  const handleOpenEditCustomer = (cust: Customer) => {
    setEditingCustomer(cust);
    setCustName(cust.name);
    setCustPhone(cust.phone);
    setCustEmail(cust.email);
    setCustPoints(cust.points.toString());
    setCustomerModalOpen(true);
  };

  /**
   * Saves the customer form, creating a new record or updating the one being
   * edited. A blank name is rejected without a message: the field is required
   * and empty, which the form already shows.
   */
  const handleSubmitCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custName.trim()) return;

    const payload = {
      name: custName.trim(),
      phone: custPhone.trim(),
      email: custEmail.trim(),
      // Floored at zero, as updateCustomerPoints does on every other path into
      // this field. The edit form is the one place a balance is set directly
      // rather than moved by a delta, and it accepted "-50" — a negative
      // balance no sale can work off and no redemption can reach.
      points: Math.max(0, parseInt(custPoints, 10) || 0),
    };

    if (editingCustomer) {
      const updated = {
        ...editingCustomer,
        ...payload,
      };
      handleUpdateCustomer(updated);
      syncToCloudIfEnabled(undefined, undefined, [updated]);
    } else {
      const added = handleAddCustomer(payload.name, payload.phone, payload.email);
      syncToCloudIfEnabled(undefined, undefined, [added]);
    }
    setCustomerModalOpen(false);
  };

  const confirmDelete = (cust: Customer) => {
    setCustomerToDelete(cust);
    setDeleteModalOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (customerToDelete) {
      handleDeleteCustomer(customerToDelete.id);
      if (selectedCustomerId === customerToDelete.id) setSelectedCustomerId(null);
      setDeleteModalOpen(false);
      setCustomerToDelete(null);
    }
  };

  const getCustomerTier = (points: number) => {
    if (points >= 200)
      return {
        name: t('customers.tierPlatinum'),
        badge: 'badge-primary',
      };
    if (points >= 100)
      return {
        name: t('customers.tierGold'),
        badge: 'badge-warn',
      };
    return {
      name: t('customers.tierSilver'),
      badge: '',
    };
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  return (
    <div
      id="customers-root"
      className="flex-1 flex h-screen overflow-hidden bg-background p-6 text-foreground"
    >
      <div
        id="customer-directory-section"
        className="flex-1 flex flex-col min-w-0 pe-6 overflow-hidden"
      >
        {/* Header */}
        <div
          id="customers-header"
          className="mb-6 shrink-0 flex items-center justify-between gap-4"
        >
          <div>
            <h2 className="page-title">{t('customers.customerLoyaltyCrm')}</h2>
            <p className="text-muted-foreground text-xs sm:text-sm mt-0.5">
              {t('customers.manageCustomerAccounts')}
            </p>
          </div>
          <button
            id="add-customer-trigger-btn"
            onClick={handleOpenAddCustomer}
            className="btn-primary shrink-0"
          >
            <UserPlus size={15} />
            <span>{t('customers.newCustomer')}</span>
          </button>
        </div>

        {/* Filter / Search Bar */}
        <div
          id="customers-filters"
          className="bg-card border border-border rounded-card p-3 shadow-2xs mb-5 shrink-0"
        >
          <div className="flex flex-col 2xl:flex-row gap-2.5">
            <div className="field flex-1 flex items-center gap-2 py-0">
              <Search size={15} className="text-muted-foreground shrink-0" />
              <input
                id="customer-search-input"
                type="text"
                aria-label={t('customers.searchCrm')}
                placeholder={t('customers.searchCrm')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="flex-1 bg-transparent border-none text-foreground text-xs sm:text-sm focus:outline-none placeholder:text-muted-foreground"
              />
            </div>
            <div className="flex bg-secondary/40 border border-border p-0.5 rounded-control shrink-0">
              {(
                [
                  { id: 'name', label: t('customers.alphabetical') },
                  { id: 'spent', label: t('customers.totalSpent') },
                  { id: 'visit', label: t('customers.lastVisit') },
                  { id: 'points', label: t('customers.loyaltyPoints') },
                  { id: 'date', label: t('customers.joinDate') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  onClick={() => setSortBy(opt.id)}
                  aria-pressed={sortBy === opt.id}
                  className={`flex-auto px-2 xl:px-3 py-1 rounded-control text-xs font-medium whitespace-nowrap transition-all ${
                    sortBy === opt.id ? 'chosen' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Customer Cards Grid */}
        <div id="crm-grid-container" className="flex-1 overflow-y-auto pe-1 scrollbar-none">
          {sortedAndFilteredCustomers.length === 0 ? (
            <div className="bg-card border border-dashed border-border rounded-card p-12 flex flex-col items-center justify-center text-center">
              <div className="size-10 rounded-full bg-secondary flex items-center justify-center text-muted-foreground mb-3">
                <Users size={18} />
              </div>
              <h3 className="section-title mb-1">{t('customers.noCustomersMatching')}</h3>
              <p className="text-muted-foreground text-xs mb-5 max-w-sm">
                {t('customers.noMatchHint')}
              </p>
              <button onClick={handleOpenAddCustomer} className="btn-secondary">
                + {t('customers.newCustomer')}
              </button>
            </div>
          ) : (
            <div
              id="crm-grid"
              className="grid grid-cols-[repeat(auto-fill,minmax(min(15rem,100%),1fr))] gap-3 pb-4"
            >
              {sortedAndFilteredCustomers.map((cust) => {
                const tier = getCustomerTier(cust.points);
                const isSelected = cust.id === selectedCustomerId;
                const initials = getInitials(cust.name);
                const lastVisit = book.byId.get(cust.id)?.lastVisit;

                return (
                  <div
                    key={cust.id}
                    id={`crm-card-${cust.id}`}
                    onClick={() => setSelectedCustomerId(cust.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedCustomerId(cust.id);
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-pressed={isSelected}
                    className={`bg-card border rounded-card p-4 shadow-2xs transition-all cursor-pointer flex flex-col justify-between group ${
                      isSelected
                        ? 'chosen'
                        : 'border-border hover:border-foreground/30 hover:bg-secondary/15'
                    }`}
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <div className="size-10 rounded-full bg-secondary border border-border flex items-center justify-center font-medium text-xs text-foreground shrink-0">
                        {initials}
                      </div>
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{cust.name}</p>
                        <div className="flex flex-col space-y-0.5 text-xs text-muted-foreground">
                          {cust.email && (
                            <span className="flex items-center gap-1 truncate">
                              <Mail size={11} className="text-muted-foreground shrink-0" />
                              <span className="truncate">{cust.email}</span>
                            </span>
                          )}
                          {cust.phone && (
                            <span className="flex items-center gap-1">
                              <Phone size={11} className="text-muted-foreground shrink-0" />{' '}
                              <span dir="ltr">{cust.phone}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <dl className="grid grid-cols-2 gap-2 mb-2 text-xs">
                      <div>
                        <dt className="text-muted-foreground">{t('customers.totalSpent')}</dt>
                        <dd className="customer-spent num text-sm font-semibold">
                          {settings.currency}
                          {fmtAmount(book.byId.get(cust.id)?.totalSpent ?? 0)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">{t('customers.lastVisit')}</dt>
                        <dd className="customer-visit num text-sm font-semibold">
                          {lastVisit ? shortDate(lastVisit) : t('customers.never')}
                        </dd>
                      </div>
                    </dl>

                    <div className="flex items-center justify-between gap-2 mt-auto pt-2 border-t border-border">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`badge ${tier.badge}`}>{tier.name}</span>
                        <div className="badge">
                          <span className="num font-semibold text-xs text-foreground">
                            {cust.points}
                          </span>
                          {t('customers.pointsShort')}
                        </div>
                      </div>
                      {/* Always shown: a touch till has no hover to reveal them with. */}
                      <div className="flex shrink-0 items-center">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditCustomer(cust);
                          }}
                          className="icon-btn hover:text-foreground hover:bg-secondary"
                          aria-label={t('customers.editCustomerDetails')}
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          id={`del-cust-${cust.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            confirmDelete(cust);
                          }}
                          className="icon-btn hover:text-bad hover:bg-bad/10"
                          aria-label={t('customers.deleteCustomerRecord')}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* CRM Profile Sidebar */}
      <div
        id="crm-profile-section"
        className="w-80 bg-card border border-border rounded-card shadow-xs flex flex-col overflow-hidden shrink-0"
      >
        {activeCustomer ? (
          <div className="flex flex-col h-full">
            <div className="p-4 border-b border-border bg-secondary/20 flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="size-11 rounded-full bg-secondary border border-border flex items-center justify-center font-semibold text-sm text-foreground">
                  {getInitials(activeCustomer.name)}
                </div>
                <div>
                  <h3 className="section-title">{activeCustomer.name}</h3>
                  <span className="text-xs text-muted-foreground mt-0.5 block">
                    {t('common.id', { id: activeCustomer.id.substring(0, 8) })}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedCustomerId(null)}
                className="icon-btn hover:text-foreground hover:bg-secondary"
                aria-label={t('register.close')}
              >
                <X size={15} />
              </button>
            </div>

            <div className="flex-1 p-4 overflow-y-auto space-y-5 scrollbar-none">
              <div id="crm-stats-block" className="grid grid-cols-2 gap-2">
                <div className="bg-secondary/40 border border-border rounded-control p-3 text-center">
                  <span className="label block mb-1">{t('customers.totalSpent')}</span>
                  <p className="num font-semibold text-sm sm:text-base text-foreground">
                    {settings.currency}
                    {fmtAmount(activeCustomerStats.totalSpent)}
                  </p>
                </div>
                <div className="bg-secondary/40 border border-border rounded-control p-3 text-center">
                  <span className="label block mb-1">{t('customers.orderCount')}</span>
                  <p className="num font-semibold text-sm sm:text-base text-foreground">
                    {activeCustomerStats.totalVisits}
                  </p>
                </div>
                <div className="bg-secondary/60 border border-border rounded-control p-3 text-center col-span-2">
                  <span className="label block mb-1">{t('customers.averageTicketValue')}</span>
                  <p className="num font-semibold text-base sm:text-lg text-foreground">
                    {settings.currency}
                    {fmtAmount(activeCustomerStats.averageSpent)}
                  </p>
                </div>
              </div>

              <div className="space-y-2.5">
                <h4 className="section-title flex items-center gap-1.5 pb-2 border-b border-border">
                  <ShoppingBag size={13} /> {t('customers.purchaseHistoryLog')}
                </h4>
                {activeCustomerTransactions.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6 bg-secondary/30 rounded-control border border-dashed border-border">
                    {t('customers.noLinkedSales')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {activeCustomerTransactions
                      .slice()
                      .reverse()
                      .map((tx) => (
                        <div
                          key={tx.id}
                          className="bg-secondary/30 hover:bg-secondary/60 border border-border rounded-control p-2.5 flex items-center justify-between transition-colors"
                        >
                          <div>
                            <span
                              dir="ltr"
                              className="num font-medium text-foreground text-sm block text-start"
                            >
                              {saleLabel(tx)}
                            </span>
                            <span className="text-xs text-muted-foreground mt-0.5 block">
                              {showDate(tx.date)}
                            </span>
                          </div>
                          <div className="text-end">
                            <span className="num font-semibold text-xs text-foreground block">
                              {settings.currency}
                              {fmtAmount(tx.total)}
                            </span>
                            <span
                              className={`badge ${tx.status === 'refunded' ? 'badge-bad' : 'badge-good'}`}
                            >
                              {tx.status === 'refunded'
                                ? t('customers.refunded')
                                : t('customers.completed')}
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <CustomersGlance
            customers={customers}
            book={book}
            currency={settings.currency}
            pointValue={settings.loyaltyPointsRate > 0 ? settings.loyaltyPointValue : 0}
            onOpen={setSelectedCustomerId}
          />
        )}
      </div>

      {/* Customer Create/Edit Modal */}
      <AnimatePresence>
        {customerModalOpen && (
          <div
            id="crm-form-modal"
            className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4"
          >
            <motion.div
              ref={customerModalRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="crm-form-title"
              tabIndex={-1}
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              className="bg-card border border-border rounded-window shadow-xl max-w-sm w-full overflow-hidden"
            >
              <div className="p-4 border-b border-border flex justify-between items-center bg-secondary/20">
                <h3 id="crm-form-title" className="page-title">
                  {editingCustomer
                    ? t('customers.editCustomerRecord')
                    : t('customers.registerNewCustomer')}
                </h3>
                <button
                  type="button"
                  onClick={() => setCustomerModalOpen(false)}
                  className="icon-btn hover:text-foreground hover:bg-secondary"
                  aria-label={t('register.close')}
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSubmitCustomer}>
                <div className="p-4 space-y-3.5">
                  <div className="space-y-1">
                    <label htmlFor="form-cust-name" className="label block">
                      {t('customers.customerFullName')}
                    </label>
                    <input
                      id="form-cust-name"
                      type="text"
                      required
                      placeholder={t('customers.namePlaceholder')}
                      value={custName}
                      onChange={(e) => setCustName(e.target.value)}
                      className="field w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="form-cust-phone" className="label block">
                      {t('customers.phoneNumber')}
                    </label>
                    <input
                      id="form-cust-phone"
                      type="tel"
                      dir="auto"
                      placeholder={t('customers.phonePlaceholder')}
                      value={custPhone}
                      onChange={(e) => setCustPhone(e.target.value)}
                      className="field w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="form-cust-email" className="label block">
                      {t('customers.emailAddress')}
                    </label>
                    <input
                      id="form-cust-email"
                      type="email"
                      dir="auto"
                      placeholder={t('customers.emailPlaceholder')}
                      value={custEmail}
                      onChange={(e) => setCustEmail(e.target.value)}
                      className="field w-full"
                    />
                  </div>

                  {editingCustomer && (
                    <div className="space-y-1 pt-2 border-t border-border">
                      <label className="label block">{t('customers.adjustLoyaltyPoints')}</label>
                      <input
                        id="form-cust-points"
                        type="number"
                        min="0"
                        value={custPoints}
                        onChange={(e) => setCustPoints(e.target.value)}
                        className="field w-full num font-semibold"
                      />
                    </div>
                  )}
                </div>

                <div className="p-4 border-t border-border bg-secondary/20 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomerModalOpen(false)}
                    className="btn-secondary"
                  >
                    {t('customers.cancel')}
                  </button>
                  <button type="submit" id="form-submit-cust-btn" className="btn-primary">
                    <Check size={14} />
                    <span>{t('customers.saveCustomer')}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Delete Confirmation Modal */}
      <AnimatePresence>
        {deleteModalOpen && customerToDelete && (
          <div className="fixed inset-0 modal-backdrop flex items-center justify-center z-50 p-4">
            <motion.div
              ref={deleteModalRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="crm-delete-title"
              tabIndex={-1}
              initial={{ scale: 0.98, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.98, opacity: 0 }}
              className="bg-card border border-border rounded-window shadow-xl max-w-sm w-full overflow-hidden"
            >
              <div className="p-5 flex flex-col items-center text-center">
                <div className="size-11 bg-bad/10 text-bad rounded-full flex items-center justify-center mb-3">
                  <AlertTriangle size={22} />
                </div>
                <h3 id="crm-delete-title" className="page-title mb-1">
                  {t('customers.deleteConfirm', { name: customerToDelete.name })}
                </h3>
                <p className="text-xs text-muted-foreground mb-5">
                  {t('customers.deleteIrreversible')}
                </p>
                <div className="flex w-full gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteModalOpen(false);
                      setCustomerToDelete(null);
                    }}
                    className="btn-secondary flex-1"
                  >
                    {t('customers.cancel')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteConfirm}
                    className="btn-destructive flex-1"
                  >
                    {t('customers.delete')}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
