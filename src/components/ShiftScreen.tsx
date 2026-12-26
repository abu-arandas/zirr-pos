import { useMemo, useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Clock,
  Coins,
  DollarSign,
  LockKeyhole,
  Unlock,
  Printer,
  AlertTriangle,
  Check,
  User,
  ShoppingBag,
  Timer,
  ArrowDownLeft,
  ArrowUpRight,
  Share2,
  Copy,
  Mail,
  Send,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShiftStore } from '../stores/shiftStore';
import { useTransactionStore } from '../stores/transactionStore';
import { useAuthStore } from '../stores/authStore';
import { useSettingsStore } from '../stores/settingsStore';
import { drawerCash, shiftActivity, summarizeShift } from '../lib/shiftReport';
import { cleanAmount } from '../lib/cashPad';
import { denominationsFor, EMPTY_COUNT } from '../lib/denominations';
import { pendingCloudWrites } from '../lib/sync';
import { escapeHtml } from '../lib/utils/formatting';
import { openDetachedPrintWindow } from '../lib/utils/dom';
import { CashMovementType, Shift } from '../types';
import { askConfirmation, notify } from '../lib/utils/ui';
import { CashMovementModal } from './shift/CashMovementModal';
import { CountDrawerModal } from './shift/CountDrawerModal';
import { ModalShell } from './shared/ModalShell';
import { useModalA11y } from '../lib/useModalA11y';
import {
  generateDailySummaryText,
  shareToWhatsApp,
  shareViaEmail,
  copyReportToClipboard,
} from '../lib/dailySummaryReport';

import { moneyTolerance } from '../lib/money';
import { useMoney } from '../lib/useMoney';
import { showDate, showDateTime, showTime } from '../lib/formatDate';
/**
 * Shift screen: open and close a drawer with an opening float, manage petty cash
 * pay-ins and payouts, and produce the Z-report reconciling counted cash against expected.
 */
export default function ShiftScreen() {
  const { round: roundAmt, amount: fmtAmount, digits } = useMoney();
  // A drawer is balanced when it is off by less than half the smallest unit.
  const tolerance = moneyTolerance(digits);

  const { t, i18n } = useTranslation();
  const { shifts, currentShiftId, cashMovements, refunds, openShift, closeShift } = useShiftStore();
  const { transactions } = useTransactionStore();
  const { currentUser } = useAuthStore();
  const { settings } = useSettingsStore();
  const cur = settings.currency;

  const [openFloat, setOpenFloat] = useState('');
  const [countedCash, setCountedCash] = useState('');
  const [closeNote, setCloseNote] = useState('');
  const denominations = denominationsFor(settings);
  const [countOpen, setCountOpen] = useState(false);
  const [drawerCount, setDrawerCount] = useState(EMPTY_COUNT);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  // Cash movement modal state
  const [movementModalOpen, setMovementModalOpen] = useState(false);
  const [movementType, setMovementType] = useState<CashMovementType>('pay_out');
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const shareModalRef = useModalA11y(shareMenuOpen, () => setShareMenuOpen(false));

  useEffect(() => {
    const interval = setInterval(() => setCurrentTime(Date.now()), 60000);
    return () => clearInterval(interval);
  }, []);

  const currentShift = shifts.find((s) => s.id === currentShiftId) || null;

  const currentShiftMovements = useMemo(
    () => (currentShift ? cashMovements.filter((m) => m.shiftId === currentShift.id) : []),
    [cashMovements, currentShift],
  );

  const totalPayIns = useMemo(
    () =>
      currentShiftMovements.filter((m) => m.type === 'pay_in').reduce((s, m) => s + m.amount, 0),
    [currentShiftMovements],
  );

  const totalPayOuts = useMemo(
    () =>
      currentShiftMovements.filter((m) => m.type === 'pay_out').reduce((s, m) => s + m.amount, 0),
    [currentShiftMovements],
  );

  const activity = useMemo(
    () =>
      currentShift
        ? shiftActivity(currentShift.id, transactions, refunds)
        : { sales: [], refunds: [] },
    [transactions, refunds, currentShift],
  );
  const summary = useMemo(() => summarizeShift(activity, digits), [activity, digits]);
  const expectedCash = currentShift
    ? summary.expectedCash(currentShift.openingFloat, currentShiftMovements)
    : 0;
  const variance = countedCash !== '' ? roundAmt(parseFloat(countedCash) - expectedCash) : null;

  // Worked out when the records change rather than on every render: each one reads the whole sales history, and
  // counting the drawer renders this screen once per digit.
  const closedShifts = useMemo(
    () =>
      shifts
        .filter((shift) => shift.closedAt)
        .map((shift) => {
          const { grossSales } = summarizeShift(
            shiftActivity(shift.id, transactions, refunds),
            digits,
          );
          const expected = drawerCash(shift, transactions, refunds, cashMovements, digits);
          return {
            shift,
            grossSales,
            variance: roundAmt((shift.countedCash ?? 0) - expected),
          };
        }),
    [shifts, transactions, refunds, cashMovements, digits, roundAmt],
  );

  const handleOpen = () => {
    const float = parseFloat(openFloat) || 0;
    openShift(currentUser?.name ?? 'Unknown', float);
    setOpenFloat('');
    setDrawerCount(EMPTY_COUNT);
  };

  const handleClose = async () => {
    if (!currentShift) return;
    const counted = parseFloat(countedCash) || 0;

    // Closing a shift is the moment an unpushed sale stops being a detail.
    // The Z-report is produced from local data and reconciles correctly either
    // way, but the head office sees the cloud — so a drawer closed with a
    // backlog reconciles here and is short there, and nobody finds out until
    // the numbers are compared days later. The count is read fresh rather than
    // from the badge: the operator may have been sitting on this screen while
    // the queue drained, and a stale warning is worse than none.
    const owed = await pendingCloudWrites();
    if (owed > 0) {
      const proceed = await askConfirmation(t('shift.confirmCloseWithPending', { count: owed }));
      if (!proceed) return;
    } else if (!(await askConfirmation(t('shift.confirmClose')))) {
      return;
    }

    closeShift(currentShift.id, counted, closeNote, currentUser?.name ?? 'Unknown');
    setCountedCash('');
    setDrawerCount(EMPTY_COUNT);
    setCloseNote('');
  };

  /**
   * Prints a shift's Z-report: what the register took, broken down by tender,
   * against the cash actually counted at close.
   */
  const printReport = (shift: Shift) => {
    const movements = cashMovements.filter((m) => m.shiftId === shift.id);
    const s = summarizeShift(shiftActivity(shift.id, transactions, refunds), digits);
    const expected = s.expectedCash(shift.openingFloat, movements);
    // Printed as their own rows, not just folded into EXPECTED CASH. Without
    // them the document does not reconcile on its face: float plus cash sales
    // minus refunds does not reach the expected figure, and nothing on the page
    // accounts for the difference.
    const payIns = movements
      .filter((m) => m.type === 'pay_in')
      .reduce((sum, m) => sum + m.amount, 0);
    const payOuts = movements
      .filter((m) => m.type === 'pay_out')
      .reduce((sum, m) => sum + m.amount, 0);
    const counted = shift.countedCash ?? 0;
    const w = openDetachedPrintWindow();
    if (!w) return;
    const esc = escapeHtml;
    // row() escapes both of its arguments, so callers pass RAW values. Passing
    // pre-escaped text (which is what `esc(cur)` and `esc(shift.openedBy)` used
    // to do) escapes it twice and prints a store named "Ben & Co" as
    // "Ben &amp; Co". The two places that interpolate outside row() escape for
    // themselves.
    const c = cur;
    const row = (label: string, val: string) =>
      `<div class="flex-row"><span>${esc(label)}</span><span>${esc(val)}</span></div>`;
    // Translated like every other operator-facing surface. These labels were
    // English literals, so an Arabic store — the default currency here is JOD —
    // printed its whole drawer reconciliation in a language its staff may not
    // read, while the receipts beside it came out correctly in Arabic.
    const rtl = i18n.language === 'ar';
    // Figures stay LTR inside an RTL document: "8.80" must not reorder, and
    // isolation alone leaves a currency-prefixed amount rendering backwards.
    const amountRow = (label: string, value: string) =>
      `<div class="flex-row"><span>${esc(label)}</span><span class="ltr">${esc(value)}</span></div>`;
    w.document.write(`<html lang="${rtl ? 'ar' : 'en'}" dir="${rtl ? 'rtl' : 'ltr'}"><head>
      <meta charset="utf-8" />
      <title>${esc(t('shift.printReport'))} ${esc(shift.id)}</title><style>
      body{font-family:${rtl ? "'Segoe UI',Tahoma,Arial,sans-serif" : "'Courier New',monospace"};width:80mm;padding:8px;font-size:12px;color:#000}
      .center{text-align:center}.bold{font-weight:bold}.divider{border-top:1px dashed #000;margin:8px 0}
      .flex-row{display:flex;justify-content:space-between;gap:2mm}
      .flex-row>span{unicode-bidi:isolate}
      .ltr{direction:ltr;unicode-bidi:isolate;white-space:nowrap;font-variant-numeric:tabular-nums}</style></head>
      <body onload="window.print();window.close()">
      <div class="center bold">${esc(settings.storeName)}</div>
      <div class="center">${esc(t('shift.zReportTitle'))}</div><div class="divider"></div>
      ${row(t('shift.openedAt'), showDateTime(shift.openedAt))}
      ${row(t('shift.operator'), shift.openedBy)}
      ${shift.closedAt ? row(t('shift.closedAt'), showDateTime(shift.closedAt)) : ''}
      <div class="divider"></div>
      ${amountRow(t('shift.sales'), String(s.saleCount))}
      ${amountRow(t('shift.gross'), c + fmtAmount(s.grossSales))}
      ${amountRow(t('shift.cashSales'), c + fmtAmount(s.cashSales))}
      ${amountRow(t('register.payCard'), c + fmtAmount(s.cardSales))}
      ${amountRow(t('register.payMobile'), c + fmtAmount(s.mobileSales))}
      ${amountRow(t('register.payGift'), c + fmtAmount(s.giftSales))}
      ${amountRow(t('shift.cashRefunds'), c + fmtAmount(s.cashRefunds))}
      <div class="divider"></div>
      ${amountRow(t('shift.openingFloat'), c + fmtAmount(shift.openingFloat))}
      ${payIns > 0 ? amountRow(t('shift.payIns'), c + fmtAmount(payIns)) : ''}
      ${payOuts > 0 ? amountRow(t('shift.payOuts'), c + fmtAmount(payOuts)) : ''}
      ${amountRow(t('shift.expectedCash'), c + fmtAmount(expected))}
      ${shift.closedAt ? amountRow(t('shift.countedCash'), c + fmtAmount(counted)) : ''}
      ${shift.closedAt ? `<div class="flex-row bold"><span>${esc(t('shift.variance'))}</span><span class="ltr">${esc(c + fmtAmount(counted - expected))}</span></div>` : ''}
      <div class="divider"></div>
      <div class="center">${esc(showDateTime(new Date()))}</div>
      </body></html>`);
    w.document.close();
  };

  const getShiftDuration = (openedAt: string) => {
    const start = new Date(openedAt).getTime();
    const diff = Math.max(0, currentTime - start);
    const hrs = Math.floor(diff / 3600000);
    const mins = Math.floor((diff % 3600000) / 60000);
    return t('shift.duration', { hours: hrs, minutes: mins });
  };

  const countButton = denominations && (
    <button
      id="count-drawer-btn"
      type="button"
      onClick={() => setCountOpen(true)}
      className="btn-secondary w-full mt-2"
    >
      <Coins size={16} />
      {t('shift.countDrawer')}
    </button>
  );

  return (
    <div className="flex-1 flex flex-col h-screen overflow-hidden bg-background p-6 text-foreground">
      <div className="mb-6 shrink-0 flex items-center justify-between">
        <div>
          <h2 className="page-title">{t('shift.title')}</h2>
          <p className="text-muted-foreground text-xs sm:text-sm mt-0.5">{t('shift.subtitle')}</p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-6 pe-1">
        <AnimatePresence mode="wait">
          {!currentShift ? (
            <motion.div
              key="no-shift"
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.98 }}
              className="bg-card border border-border rounded-card p-8 max-w-md mx-auto text-center shadow-xs"
            >
              <div className="mx-auto size-12 rounded-full bg-secondary border border-border text-foreground flex items-center justify-center mb-4">
                <Unlock size={20} />
              </div>
              <h3 className="section-title mb-1">{t('shift.noOpenShift')}</h3>
              <p className="text-xs text-muted-foreground mb-6">{t('shift.openHint')}</p>

              <div className="text-start bg-secondary/30 p-4 rounded-card border border-border">
                <label htmlFor="opening-float-input" className="label block mb-2">
                  {t('shift.openingFloat')}
                </label>
                <div className="field flex items-center py-0">
                  <span className="text-sm text-muted-foreground">{cur}</span>
                  <input
                    id="opening-float-input"
                    inputMode="decimal"
                    value={openFloat}
                    onChange={(e) => setOpenFloat(cleanAmount(e.target.value, digits))}
                    placeholder={fmtAmount(0)}
                    className="flex-1 min-w-0 bg-transparent border-none p-2 num text-xl font-semibold text-foreground focus:outline-none"
                  />
                </div>
                {countButton}
              </div>

              <button
                id="open-shift-btn"
                onClick={handleOpen}
                disabled={openFloat === ''}
                className="btn-primary btn-main w-full mt-5"
              >
                <Unlock size={18} />
                {t('shift.openShift')}
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="active-shift"
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              className="grid grid-cols-1 lg:grid-cols-3 gap-5"
            >
              {/* Active Shift Overview */}
              <div className="lg:col-span-2 space-y-5">
                <div className="bg-card border border-border rounded-card p-5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h3 className="section-title">{t('shift.currentShift')}</h3>
                        <span className="badge badge-good">
                          <span className="dot text-good" />
                          {t('shift.open')}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-3">
                        <div className="badge">
                          <User size={13} className="text-muted-foreground" />
                          <span className="font-medium text-foreground">
                            {currentShift.openedBy}
                          </span>
                        </div>
                        <div className="badge">
                          <Timer size={13} className="text-muted-foreground" />
                          <span className="font-medium text-foreground">
                            {getShiftDuration(currentShift.openedAt)}
                          </span>
                        </div>
                        <div className="badge">
                          <ShoppingBag size={13} className="text-muted-foreground" />
                          <span className="font-medium text-foreground">
                            {summary.saleCount} {t('shift.sales')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Drawer & Report Actions */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          setMovementType('pay_in');
                          setMovementModalOpen(true);
                        }}
                        className="btn-secondary"
                      >
                        <ArrowDownLeft size={13} />
                        <span>{t('shift.payIn')}</span>
                      </button>
                      <button
                        onClick={() => {
                          setMovementType('pay_out');
                          setMovementModalOpen(true);
                        }}
                        className="btn-secondary"
                      >
                        <ArrowUpRight size={13} />
                        <span>{t('shift.payOut')}</span>
                      </button>
                      <button onClick={() => setShareMenuOpen(true)} className="btn-secondary">
                        <Share2 size={13} />
                        <span>{t('shift.dailyReport')}</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    {
                      label: t('shift.gross'),
                      val: `${cur}${fmtAmount(summary.grossSales)}`,
                    },
                    {
                      label: t('shift.cashSales'),
                      val: `${cur}${fmtAmount(summary.cashSales)}`,
                    },
                    {
                      label: t('dashboard.card'),
                      val: `${cur}${fmtAmount(summary.cardSales)}`,
                    },
                    {
                      label: t('dashboard.mobile'),
                      val: `${cur}${fmtAmount(summary.mobileSales)}`,
                    },
                    {
                      label: t('shift.cashRefunds'),
                      val: `${cur}${fmtAmount(summary.cashRefunds)}`,
                    },
                  ].map((s) => (
                    <div
                      key={s.label}
                      className="bg-card border border-border rounded-card p-4 shadow-2xs"
                    >
                      <span className="label block mb-1.5">{s.label}</span>
                      <span className="font-semibold text-xl num text-foreground">{s.val}</span>
                    </div>
                  ))}
                </div>

                {/* Petty Cash & Drawer Movements Log */}
                <div className="bg-card border border-border rounded-card p-5 shadow-2xs">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="section-title flex items-center gap-2">
                      <DollarSign size={14} className="text-muted-foreground" />
                      {t('shift.movementsLog', { count: currentShiftMovements.length })}
                    </h4>
                  </div>
                  {currentShiftMovements.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">{t('shift.noMovements')}</p>
                  ) : (
                    <div className="space-y-2">
                      {currentShiftMovements.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between p-2.5 rounded-control border border-border/70 bg-secondary/30 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`size-6 rounded-control flex items-center justify-center ${
                                m.type === 'pay_in'
                                  ? 'bg-good/10 text-good'
                                  : 'bg-warn/10 text-warn'
                              }`}
                            >
                              {m.type === 'pay_in' ? (
                                <ArrowDownLeft size={13} />
                              ) : (
                                <ArrowUpRight size={13} />
                              )}
                            </div>
                            <div>
                              <span className="font-medium text-foreground block">{m.reason}</span>
                              <span className="text-xs text-muted-foreground">
                                {showTime(m.createdAt)} • {m.performedBy}
                              </span>
                            </div>
                          </div>
                          <span
                            className={`font-semibold num ${
                              m.type === 'pay_in' ? 'text-good' : 'text-warn'
                            }`}
                          >
                            {m.type === 'pay_in' ? '+' : '-'}
                            {cur}
                            {fmtAmount(m.amount)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Close Shift (Z-Report Style) */}
              <div className="bg-card border border-border rounded-card p-5 shadow-2xs flex flex-col justify-between">
                <div>
                  <h3 className="section-title flex items-center gap-2 mb-4">
                    <LockKeyhole size={15} className="text-muted-foreground" />{' '}
                    {t('shift.closeReconcile')}
                  </h3>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between items-center border-b border-dashed border-border pb-2">
                      <span className="text-muted-foreground">{t('shift.openingFloat')}</span>
                      <span className="num font-medium text-foreground">
                        {cur}
                        {fmtAmount(currentShift.openingFloat)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center border-b border-dashed border-border pb-2">
                      <span className="text-muted-foreground">{t('shift.cashSales')}</span>
                      <span className="num font-medium text-foreground">
                        +{cur}
                        {fmtAmount(summary.cashSales)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center border-b border-dashed border-border pb-2">
                      <span className="text-muted-foreground">{t('shift.cashRefunds')}</span>
                      <span
                        className={`num font-medium ${summary.cashRefunds > 0 ? 'text-bad' : ''}`}
                      >
                        -{cur}
                        {fmtAmount(summary.cashRefunds)}
                      </span>
                    </div>
                    {totalPayIns > 0 && (
                      <div className="flex justify-between items-center border-b border-dashed border-border pb-2">
                        <span className="text-muted-foreground">{t('shift.cashDeposits')}</span>
                        <span className="num font-medium text-good">
                          +{cur}
                          {fmtAmount(totalPayIns)}
                        </span>
                      </div>
                    )}
                    {totalPayOuts > 0 && (
                      <div className="flex justify-between items-center border-b border-dashed border-border pb-2">
                        <span className="text-muted-foreground">{t('shift.pettyCash')}</span>
                        <span className="num font-medium text-warn">
                          -{cur}
                          {fmtAmount(totalPayOuts)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between items-center border-b border-border pb-2.5 mb-3">
                      <span className="font-semibold text-foreground">
                        {t('shift.expectedCash')}
                      </span>
                      <span className="font-semibold num text-foreground text-sm">
                        {cur}
                        {fmtAmount(expectedCash)}
                      </span>
                    </div>

                    <div className="pt-1">
                      <label htmlFor="counted-cash-input" className="label block mb-1.5">
                        {t('shift.countedCash')}
                      </label>
                      <div className="field flex items-center py-0">
                        <span className="text-xs text-muted-foreground">{cur}</span>
                        <input
                          id="counted-cash-input"
                          inputMode="decimal"
                          value={countedCash}
                          onChange={(e) => setCountedCash(cleanAmount(e.target.value, digits))}
                          placeholder={fmtAmount(0)}
                          className="min-w-0 flex-1 bg-transparent border-none p-2 num text-base font-semibold text-foreground focus:outline-none"
                        />
                      </div>
                      {countButton}
                    </div>

                    {variance !== null && (
                      <div
                        className={`flex justify-between items-center text-xs rounded-control px-3 py-2 border ${
                          Math.abs(variance) < tolerance
                            ? 'bg-good/10 border-good/20 text-good'
                            : 'bg-bad/10 border-bad/20 text-bad'
                        }`}
                      >
                        <span className="font-semibold flex items-center gap-1.5">
                          {Math.abs(variance) < tolerance ? (
                            <Check size={13} />
                          ) : (
                            <AlertTriangle size={13} />
                          )}
                          {t('shift.variance')}
                        </span>
                        <span className="num font-semibold">
                          {variance >= 0 ? '+' : '-'}
                          {cur}
                          {fmtAmount(Math.abs(variance))}
                        </span>
                      </div>
                    )}

                    <div className="pt-1">
                      <input
                        type="text"
                        value={closeNote}
                        onChange={(e) => setCloseNote(e.target.value)}
                        placeholder={t('shift.notePlaceholder')}
                        className="field w-full"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-4">
                  <button
                    id="close-shift-btn"
                    onClick={handleClose}
                    disabled={countedCash === ''}
                    className="btn-destructive btn-main w-full"
                  >
                    {t('shift.closeShift')}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Shift History Table */}
        {closedShifts.length > 0 && (
          <div className="bg-card border border-border rounded-card p-5 shadow-2xs mt-6">
            <h3 className="section-title mb-4 flex items-center gap-2">
              <Clock size={15} className="text-muted-foreground" />
              {t('shift.pastShifts')}
            </h3>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="label border-b border-border">
                    <th className="pb-2 px-3 text-start">{t('shift.operator')}</th>
                    <th className="pb-2 px-3 text-start">{t('shift.closedBy')}</th>
                    <th className="pb-2 px-3 text-start">{t('shift.openedAt')}</th>
                    <th className="pb-2 px-3 text-start">{t('shift.closedAt')}</th>
                    <th className="pb-2 px-3 text-end">{t('shift.gross')}</th>
                    <th className="pb-2 px-3 text-end">{t('shift.variance')}</th>
                    <th className="pb-2 px-3 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {closedShifts.map(({ shift, grossSales, variance: v }) => {
                    return (
                      <tr key={shift.id} className="hover:bg-secondary/15 transition-colors group">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-2">
                            <div className="size-6 rounded-full bg-secondary border border-border flex items-center justify-center text-foreground font-semibold text-xs">
                              {shift.openedBy.charAt(0).toUpperCase()}
                            </div>
                            <span className="font-medium text-foreground">{shift.openedBy}</span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          {shift.closedBy ? (
                            <div className="flex items-center gap-2">
                              <div className="size-6 rounded-full bg-secondary border border-border flex items-center justify-center text-muted-foreground font-semibold text-xs">
                                {shift.closedBy.charAt(0).toUpperCase()}
                              </div>
                              <span className="text-muted-foreground">{shift.closedBy}</span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground text-xs">
                          {showDateTime(shift.openedAt)}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground text-xs">
                          {shift.closedAt ? showDateTime(shift.closedAt) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-end num font-semibold text-foreground">
                          {cur}
                          {fmtAmount(grossSales)}
                        </td>
                        <td className="py-2.5 px-3 text-end">
                          <span
                            className={`badge num ${Math.abs(v) < tolerance ? 'badge-good' : 'badge-bad'}`}
                          >
                            {v >= 0 ? '+' : ''}
                            {cur}
                            {fmtAmount(v)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <button
                            onClick={() => printReport(shift)}
                            aria-label={t('shift.printReport')}
                            className="icon-btn hover:text-foreground hover:bg-secondary"
                            title={t('shift.printReport')}
                          >
                            <Printer size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <AnimatePresence>
          {countOpen && denominations && (
            <CountDrawerModal
              denominations={denominations}
              currency={cur}
              initial={drawerCount}
              onClose={() => setCountOpen(false)}
              onDone={(count, total) => {
                setDrawerCount(count);
                (currentShift ? setCountedCash : setOpenFloat)(total.toFixed(digits));
                setCountOpen(false);
              }}
            />
          )}
        </AnimatePresence>
        {/* Cash Movement (Pay-In / Pay-Out) Modal */}
        <AnimatePresence>
          {movementModalOpen && (
            <CashMovementModal
              initialType={movementType}
              settings={settings}
              onClose={() => setMovementModalOpen(false)}
            />
          )}
        </AnimatePresence>

        {/* Daily Summary Share Dialog */}
        <AnimatePresence>
          {shareMenuOpen && (
            <ModalShell
              id="daily-summary-modal"
              modalRef={shareModalRef}
              titleId="daily-summary-title"
              className="w-full max-w-lg p-6 flex flex-col max-h-[85vh] overflow-hidden"
              compactAnimation
            >
              <>
                <div className="flex items-center justify-between pb-3 border-b border-border">
                  <div className="flex items-center gap-2">
                    <Share2 size={16} className="text-primary" />
                    <h3 id="daily-summary-title" className="page-title">
                      {t('shift.shareDailySummary')}
                    </h3>
                  </div>
                  <button
                    onClick={() => setShareMenuOpen(false)}
                    className="icon-btn hover:text-foreground"
                  >
                    <X size={14} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto my-4 p-3.5 rounded-card border border-border bg-secondary/30 text-xs whitespace-pre-wrap leading-relaxed select-text text-foreground">
                  {generateDailySummaryText({
                    storeName: settings.storeName,
                    currency: cur,
                    digits,
                    date: showDate(new Date(), {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    }),
                    activity,
                    shift: currentShift,
                    cashMovements: currentShiftMovements,
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-border">
                  <button
                    onClick={async () => {
                      const text = generateDailySummaryText({
                        storeName: settings.storeName,
                        currency: cur,
                        digits,
                        date: showDate(new Date()),
                        activity,
                        shift: currentShift,
                        cashMovements: currentShiftMovements,
                      });
                      const ok = await copyReportToClipboard(text);
                      if (ok) notify(t('shift.copiedToClipboard'));
                    }}
                    className="btn-secondary"
                  >
                    <Copy size={13} />
                    <span>{t('shift.copyText')}</span>
                  </button>

                  <button
                    onClick={() => {
                      const text = generateDailySummaryText({
                        storeName: settings.storeName,
                        currency: cur,
                        digits,
                        date: showDate(new Date()),
                        activity,
                        shift: currentShift,
                        cashMovements: currentShiftMovements,
                      });
                      shareViaEmail(
                        t('shift.emailSubject', { store: settings.storeName || 'Zirr POS' }),
                        text,
                      );
                    }}
                    className="btn-secondary"
                  >
                    <Mail size={13} />
                    <span>{t('shift.email')}</span>
                  </button>

                  <button
                    onClick={() => {
                      const text = generateDailySummaryText({
                        storeName: settings.storeName,
                        currency: cur,
                        digits,
                        date: showDate(new Date()),
                        activity,
                        shift: currentShift,
                        cashMovements: currentShiftMovements,
                      });
                      shareToWhatsApp(text);
                    }}
                    className="btn-primary"
                  >
                    <Send size={13} />
                    <span>{t('shift.whatsapp')}</span>
                  </button>
                </div>
              </>
            </ModalShell>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
