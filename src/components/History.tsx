import { useState } from 'react';
import { Download, History as HistoryIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { SaleTransaction } from '../types';
import { useTransactionStore } from '../stores/transactionStore';
import { useSettingsStore } from '../stores/settingsStore';
import { useAuthStore } from '../stores/authStore';
import { usePrintFailureStore } from '../stores/printFailureStore';
import { commitRefund } from '../services';
import { printTransactions } from '../lib/printing/print';
import { printReceipt } from '../lib/printing/hardwarePrint';
import { printFailureMessage } from '../lib/printing/outcomeMessage';
import type { RefundSelection } from '../lib/refunds';
import { notify } from '../lib/utils/ui';
import { localDateKey } from '../lib/utils/dates';
import { toCsv, downloadCsv, transactionsToCsvRows } from '../lib/csv';
import {
  BulkActionBar,
  DeleteTransactionsModal,
  HistoryFilters,
  RefundModal,
  TransactionDetailPanel,
  TransactionTable,
  useHistoryFilters,
} from './history/index';
import { useMoney } from '../lib/useMoney';
import { EmptyState } from './shared/EmptyState';

/**
 * Sale history screen: search past transactions, reprint receipts, and issue
 * full or partial refunds.
 *
 * This module owns the data — the stores, the filter hook, printing and the
 * refund commit. Each region of the screen lives in components/history/.
 */
export interface HistoryProps {
  /** Opens the register, for whoever may sell. */
  onStartSale?: () => void;
}

export default function History({ onStartSale }: HistoryProps) {
  const { digits } = useMoney();
  const { t } = useTranslation();
  const { transactions, deleteTransactions } = useTransactionStore();
  const { settings, printerConfig, receiptLayout } = useSettingsStore();
  const { currentUser, users } = useAuthStore();

  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [refundModalTx, setRefundModalTx] = useState<SaleTransaction | null>(null);
  // Shared with the register, so a receipt that failed there is said on its sale here, and the other way round.
  const printFailure = usePrintFailureStore((s) => s.failure);
  const {
    report: reportPrintFailure,
    printed: reportPrinted,
    clear: clearPrintFailure,
  } = usePrintFailureStore.getState();

  const canDelete = currentUser?.role === 'admin' || currentUser?.role === 'manager';

  const {
    searchQuery,
    setSearchQuery,
    dateFilter,
    setDateFilter,
    statusFilter,
    setStatusFilter,
    paymentFilter,
    setPaymentFilter,
    selectedTxId,
    setSelectedTxId,
    activeTransaction,
    filteredTransactions,
    groupedTransactions,
    clearFilters,
  } = useHistoryFilters(transactions, t);

  // Restocking, the loyalty reversal, the refund patch and the cloud push all
  // live in commitRefund. It re-reads the transaction from the store first, so
  // a modal left open while another terminal's refund arrives cannot refund
  // against pre-refund quantities.
  const handleCommitRefund = (selection: RefundSelection, authorizedBy: string) => {
    if (!refundModalTx) return;
    commitRefund(
      refundModalTx.id,
      selection,
      authorizedBy,
      settings.loyaltyPointsRate,
      settings.loyaltyPointValue,
    );
    setRefundModalTx(null);
  };

  /** Prints one receipt, keeps account of whether it came out, and returns what to say when it did not. */
  const printOne = async (tx: SaleTransaction): Promise<string | null> => {
    const outcome = await printReceipt(tx, settings, printerConfig, false, receiptLayout);
    const message = printFailureMessage(outcome, printerConfig.type, t);
    if (message) reportPrintFailure(tx, 'receipt', message);
    else reportPrinted(tx.id, 'receipt');
    return message;
  };

  const handleToggleSelectAll = (checked: boolean) => {
    setSelectedTxIds(checked ? filteredTransactions.map((tx) => tx.id) : []);
  };

  const handleToggleTx = (id: string) => {
    setSelectedTxIds((prev) => {
      if (prev.includes(id)) return prev.filter((txId) => txId !== id);
      return [...prev, id];
    });
  };

  const confirmBulkDelete = () => {
    deleteTransactions(selectedTxIds);
    setSelectedTxIds([]);
    if (selectedTxId && selectedTxIds.includes(selectedTxId)) setSelectedTxId(null);
    setShowDeleteModal(false);
  };

  /**
   * Reprints every selected transaction. A system printer takes them as one
   * job; every other transport prints them one at a time and stops at the
   * first failure rather than queueing more work on a device already in
   * trouble.
   */
  const handleBulkPrint = async () => {
    const txsToPrint = transactions.filter((tx) => selectedTxIds.includes(tx.id));
    if (printerConfig.type === 'system') {
      const outcome = printTransactions(txsToPrint, settings, printerConfig, receiptLayout);
      if (outcome === 'popup-blocked') notify(t('history.standardPrintBlocked'), 'error');
      else txsToPrint.forEach((tx) => reportPrinted(tx.id, 'receipt'));
      return;
    }
    // Sequential on purpose: one printer, and a failure stops the run rather
    // than firing the rest of the batch at a device that is already unhappy.
    for (const tx of txsToPrint) {
      const message = await printOne(tx);
      if (message) {
        notify(message, 'error');
        break;
      }
    }
  };

  const togglePaymentFilter = (method: string) => {
    setPaymentFilter((prev) => {
      if (prev.includes(method)) return prev.filter((m) => m !== method);
      return [...prev, method];
    });
  };

  const exportCsv = () => {
    const rows = transactionsToCsvRows(filteredTransactions, digits);
    downloadCsv(`transactions-${localDateKey()}.csv`, toCsv(rows));
  };

  return (
    <div
      id="history-root"
      className="flex-1 flex h-screen overflow-hidden bg-background p-6 text-foreground relative"
    >
      <div
        id="transaction-list-section"
        className="flex-1 flex flex-col min-w-0 pe-6 overflow-hidden"
      >
        <div id="history-header" className="mb-5 shrink-0 flex items-start justify-between gap-3">
          <div>
            <h2 className="page-title">{t('history.transactionLogs')}</h2>
            <p className="text-muted-foreground text-xs mt-0.5">{t('history.auditPastOrders')}</p>
          </div>
          <button
            id="export-csv-btn"
            onClick={exportCsv}
            disabled={filteredTransactions.length === 0}
            className="btn-secondary"
          >
            <Download size={13} /> {t('history.exportCsv')}
          </button>
        </div>

        <HistoryFilters
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          statusFilter={statusFilter}
          onStatusChange={setStatusFilter}
          dateFilter={dateFilter}
          onDateChange={setDateFilter}
          paymentFilter={paymentFilter}
          onTogglePayment={togglePaymentFilter}
        />

        <TransactionTable
          filteredTransactions={filteredTransactions}
          groupedTransactions={groupedTransactions}
          selectedTxIds={selectedTxIds}
          selectedTxId={selectedTxId}
          currency={settings.currency}
          onSelectTx={setSelectedTxId}
          onToggleTx={handleToggleTx}
          onToggleSelectAll={handleToggleSelectAll}
          empty={
            <EmptyState
              icon={HistoryIcon}
              text={t(transactions.length === 0 ? 'history.emptyLog' : 'history.noMatch')}
              action={
                transactions.length === 0
                  ? onStartSale && { label: t('common.startSale'), onClick: onStartSale }
                  : { label: t('common.clearFilters'), onClick: clearFilters }
              }
            />
          }
        />
      </div>

      <AnimatePresence>
        {activeTransaction && (
          <TransactionDetailPanel
            transaction={activeTransaction}
            settings={settings}
            receiptLayout={receiptLayout}
            onClose={() => setSelectedTxId(null)}
            onPrint={(tx) => void printOne(tx)}
            onRefund={setRefundModalTx}
            printFailure={
              printFailure?.sale.id === activeTransaction.id &&
              printFailure.printouts.includes('receipt')
                ? printFailure.message
                : null
            }
            onDismissFailure={clearPrintFailure}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedTxIds.length > 0 && (
          <BulkActionBar
            count={selectedTxIds.length}
            canDelete={canDelete}
            onPrint={handleBulkPrint}
            onDelete={() => setShowDeleteModal(true)}
            onClear={() => setSelectedTxIds([])}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDeleteModal && (
          <DeleteTransactionsModal
            count={selectedTxIds.length}
            onCancel={() => setShowDeleteModal(false)}
            onConfirm={confirmBulkDelete}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {refundModalTx && (
          <RefundModal
            transaction={refundModalTx}
            settings={settings}
            currentUser={currentUser}
            users={users}
            onClose={() => setRefundModalTx(null)}
            onCommit={handleCommitRefund}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
