import React, { useEffect, useMemo, useState } from 'react';
import { Users, Clock, DollarSign, Plus, Trash2, Receipt, X, Check, Pencil } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { DiningTable, TableStatus } from '../types';
import { useTableStore } from '../stores/tableStore';
import { useSettingsStore } from '../stores/settingsStore';
import { notify, askConfirmation } from '../lib/utils/ui';
import { useModalA11y } from '../lib/useModalA11y';
import { ModalShell } from './shared/ModalShell';

import { useMoney } from '../lib/useMoney';
/**
 * The section a table falls into when none was typed. Stored as this fixed value (existing installs already
 * hold it), and shown through `tables.mainHall` so it reads in the operator's language.
 */
const DEFAULT_SECTION = 'Main Hall';

interface TableManagementProps {
  onSelectTableForRegister?: (table: DiningTable) => void;
}

export function TableManagement({ onSelectTableForRegister }: TableManagementProps) {
  const { amount: fmtAmount } = useMoney();

  const { t } = useTranslation();
  const sectionLabel = (section: string) =>
    section === DEFAULT_SECTION ? t('tables.mainHall') : section;
  const tables = useTableStore((s) => s.tables);
  const occupyTable = useTableStore((s) => s.occupyTable);
  const releaseTable = useTableStore((s) => s.releaseTable);
  const requestBill = useTableStore((s) => s.requestBill);
  const reserveTable = useTableStore((s) => s.reserveTable);
  const addTable = useTableStore((s) => s.addTable);
  const deleteTable = useTableStore((s) => s.deleteTable);
  const settings = useSettingsStore((s) => s.settings);

  const [selectedSection, setSelectedSection] = useState<string>('all');
  // "N minutes ago" needs a clock, and reading Date.now() during render does not
  // give it one: the figure only changed when something else happened to
  // re-render the screen, so a table's seated time sat frozen while it filled
  // up. Ticking state is also what makes the render pure, which is what
  // react-hooks/purity is pointing at. Same 60s cadence as ShiftScreen.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const [modalOpen, setModalOpen] = useState(false);
  // Deleting a table is rare and cannot be taken back, so it is kept away from the buttons used all day.
  const [isEditing, setIsEditing] = useState(false);
  // Focus trap, Escape-to-close and the dialog role, the same as every other
  // form dialog in the app. This one was a bare positioned div.
  const addTableModalRef = useModalA11y(modalOpen, () => setModalOpen(false));
  const [tableName, setTableName] = useState('');
  const [tableSeats, setTableSeats] = useState('4');
  const [tableSection, setTableSection] = useState('Main Hall');

  const sections = useMemo(() => {
    const list = Array.from(new Set(tables.map((t) => t.section || DEFAULT_SECTION)));
    return ['all', ...list];
  }, [tables]);

  const filteredTables = useMemo(() => {
    return tables.filter((t) => {
      if (selectedSection === 'all') return true;
      return (t.section || DEFAULT_SECTION) === selectedSection;
    });
  }, [tables, selectedSection]);

  const stats = useMemo(() => {
    const available = tables.filter((t) => t.status === 'available').length;
    const occupied = tables.filter((t) => t.status === 'occupied').length;
    const billRequested = tables.filter((t) => t.status === 'bill_requested').length;
    const reserved = tables.filter((t) => t.status === 'reserved').length;
    return { available, occupied, billRequested, reserved, total: tables.length };
  }, [tables]);

  const handleAddTableSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tableName.trim()) return;
    addTable({
      name: tableName.trim(),
      seats: parseInt(tableSeats, 10) || 2,
      section: tableSection.trim() || DEFAULT_SECTION,
    });
    setTableName('');
    setTableSeats('4');
    setModalOpen(false);
    notify(t('tables.tableAdded', { name: tableName.trim() }));
  };

  const getStatusColor = (status: TableStatus) => {
    switch (status) {
      case 'available':
        return {
          badge: 'badge-good',
          card: 'border-border',
        };
      case 'occupied':
        return {
          badge: 'badge-primary',
          card: 'border-primary/40',
        };
      case 'bill_requested':
        return {
          badge: 'badge-warn',
          card: 'border-warn/50',
        };
      case 'reserved':
        return {
          badge: '',
          card: 'border-border',
        };
    }
  };

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full bg-background text-foreground overflow-hidden">
      {/* Top Header */}
      <header className="px-6 py-3.5 border-b border-border bg-card/60 backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="page-title">{t('tables.title')}</h1>
              <span className="badge">{t('tables.count', { count: stats.total })}</span>
            </div>
            <p className="text-xs text-muted-foreground">{t('tables.subtitle')}</p>
          </div>
        </div>

        {/* Stats Strip */}
        <div className="flex items-center gap-2 bg-secondary/70 p-1 rounded-card border border-border">
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs">
            <span className="dot text-good" />
            <span className="text-muted-foreground">{t('tables.statAvailable')}</span>
            <span className="font-semibold text-foreground">{stats.available}</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs">
            <span className="dot text-primary" />
            <span className="text-muted-foreground">{t('tables.statOccupied')}</span>
            <span className="font-semibold text-foreground">{stats.occupied}</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs">
            <span className="dot text-warn" />
            <span className="text-muted-foreground">{t('tables.statBill')}</span>
            <span className="font-semibold text-foreground">{stats.billRequested}</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs">
            <span className="dot text-muted-foreground" />
            <span className="text-muted-foreground">{t('tables.statReserved')}</span>
            <span className="font-semibold text-foreground">{stats.reserved}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            id="edit-tables-btn"
            onClick={() => setIsEditing(!isEditing)}
            aria-pressed={isEditing}
            className="btn-secondary"
          >
            {isEditing ? <Check size={16} /> : <Pencil size={16} />}
            <span>{isEditing ? t('tables.doneEditing') : t('tables.editTables')}</span>
          </button>
          <button onClick={() => setModalOpen(true)} className="btn-primary">
            <Plus size={16} />
            <span>{t('tables.addTable')}</span>
          </button>
        </div>
      </header>

      {/* Sections bar */}
      <div className="px-6 py-2.5 border-b border-border/70 bg-card/30 flex items-center gap-2 overflow-x-auto">
        <span className="label me-1">{t('tables.section')}:</span>
        {sections.map((sec) => (
          <button
            key={sec}
            onClick={() => setSelectedSection(sec)}
            className={`px-3 py-1 rounded-control text-xs font-medium transition-all ${
              selectedSection === sec
                ? 'chosen'
                : 'bg-card border border-border text-muted-foreground hover:text-foreground'
            }`}
          >
            {sec === 'all' ? t('tables.allSections') : sectionLabel(sec)}
          </button>
        ))}
      </div>

      {/* Tables Grid */}
      <div className="flex-1 overflow-y-auto p-6 bg-muted/10">
        {/* As many columns as fit cards wide enough for their buttons, whatever the screen. */}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-4">
          {filteredTables.map((table) => {
            const colors = getStatusColor(table.status);
            return (
              <motion.div
                key={table.id}
                layout
                className={`rounded-card border bg-card p-4 flex flex-col justify-between shadow-xs transition-all duration-200 hover:shadow-sm ${colors.card}`}
              >
                <div>
                  {/* Card top */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div>
                      <span className="label block">
                        {sectionLabel(table.section || DEFAULT_SECTION)}
                      </span>
                      <h3 className="section-title">{table.name}</h3>
                    </div>

                    <span className={`badge ${colors.badge}`}>
                      <span className="dot" />
                      {t(`tables.status_${table.status}`)}
                    </span>
                  </div>

                  {/* Seat icons & metadata */}
                  <div className="space-y-2 py-2 border-y border-border/60">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5">
                        <Users size={13} />
                        <span>{t('tables.capacity')}</span>
                      </span>
                      <span className="font-medium text-foreground">
                        {t('tables.seats', { count: table.seats })}
                      </span>
                    </div>

                    {table.activeSince && (
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <Clock size={13} />
                          <span>{t('tables.seated')}</span>
                        </span>
                        <span className="font-medium text-foreground">
                          {t('tables.minutesAgo', {
                            count: Math.floor(
                              (now - new Date(table.activeSince).getTime()) / 60000,
                            ),
                          })}
                        </span>
                      </div>
                    )}

                    {table.totalAmount !== undefined && table.totalAmount > 0 && (
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <DollarSign size={13} />
                          <span>{t('tables.openBill')}</span>
                        </span>
                        <span className="font-semibold text-foreground text-sm num">
                          {settings.currency}
                          {fmtAmount(table.totalAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions Footer */}
                {isEditing ? (
                  <div className="mt-4 pt-2 flex">
                    <button
                      onClick={async () => {
                        if (
                          await askConfirmation(t('tables.deleteConfirm', { name: table.name }))
                        ) {
                          deleteTable(table.id);
                        }
                      }}
                      aria-label={`${t('tables.deleteTable')} — ${table.name}`}
                      className="flex-1 flex items-center justify-center gap-1.5 rounded-control border border-bad/30 text-sm font-medium text-bad hover:bg-bad/10"
                    >
                      <Trash2 size={16} />
                      {t('tables.deleteTable')}
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 pt-2 flex flex-wrap items-center gap-1.5">
                    {table.status === 'available' && (
                      <button
                        onClick={() => {
                          occupyTable(table.id);
                          if (onSelectTableForRegister) onSelectTableForRegister(table);
                        }}
                        className="flex-1 btn-primary px-2"
                      >
                        <span>{t('tables.seatAndOrder')}</span>
                      </button>
                    )}

                    {table.status === 'occupied' && (
                      <>
                        <button
                          onClick={() => {
                            if (onSelectTableForRegister) onSelectTableForRegister(table);
                          }}
                          className="flex-1 btn-secondary"
                        >
                          <Receipt size={16} />
                          <span>{t('tables.viewAddItems')}</span>
                        </button>
                        <button
                          onClick={() => requestBill(table.id)}
                          className="btn-secondary px-2.5"
                        >
                          {t('tables.requestBill')}
                        </button>
                      </>
                    )}

                    {table.status === 'bill_requested' && (
                      <>
                        <button
                          onClick={() => {
                            if (onSelectTableForRegister) onSelectTableForRegister(table);
                          }}
                          className="flex-1 btn-primary"
                        >
                          <Receipt size={16} />
                          <span>{t('tables.payCheck')}</span>
                        </button>
                        <button
                          onClick={() => releaseTable(table.id)}
                          className="px-2.5 rounded-control border border-border hover:bg-secondary text-sm"
                        >
                          {t('tables.clear')}
                        </button>
                      </>
                    )}

                    {table.status === 'available' && (
                      <button
                        onClick={() => reserveTable(table.id)}
                        className="px-2.5 rounded-control border border-border hover:bg-secondary text-sm"
                      >
                        {t('tables.reserve')}
                      </button>
                    )}

                    {table.status === 'reserved' && (
                      <button onClick={() => occupyTable(table.id)} className="flex-1 btn-primary">
                        {t('tables.seatReservation')}
                      </button>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      </div>

      {/* Modal: Add Table */}
      <AnimatePresence>
        {modalOpen && (
          <ModalShell
            id="add-table-modal"
            modalRef={addTableModalRef}
            titleId="add-table-title"
            className="w-full max-w-sm p-6"
            compactAnimation
          >
            <>
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <h3 id="add-table-title" className="page-title">
                  {t('tables.newTable')}
                </h3>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  aria-label={t('common.close')}
                  className="icon-btn hover:text-foreground"
                >
                  <X size={14} />
                </button>
              </div>

              <form onSubmit={handleAddTableSubmit} className="space-y-3.5 pt-4">
                <div>
                  <label htmlFor="add-table-name" className="label block mb-1">
                    {t('tables.nameLabel')}
                  </label>
                  <input
                    id="add-table-name"
                    type="text"
                    required
                    placeholder={t('tables.namePlaceholder')}
                    value={tableName}
                    onChange={(e) => setTableName(e.target.value)}
                    className="field w-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="add-table-seats" className="label block mb-1">
                      {t('tables.seatsLabel')}
                    </label>
                    <input
                      id="add-table-seats"
                      type="number"
                      min="1"
                      max="30"
                      value={tableSeats}
                      onChange={(e) => setTableSeats(e.target.value)}
                      className="field w-full"
                    />
                  </div>
                  <div>
                    <label htmlFor="add-table-section" className="label block mb-1">
                      {t('tables.sectionLabel')}
                    </label>
                    <input
                      id="add-table-section"
                      type="text"
                      placeholder={t('tables.mainHall')}
                      value={tableSection}
                      onChange={(e) => setTableSection(e.target.value)}
                      className="field w-full"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="btn-secondary"
                  >
                    {t('common.cancel')}
                  </button>
                  <button type="submit" className="btn-primary">
                    <Check size={13} />
                    <span>{t('tables.createTable')}</span>
                  </button>
                </div>
              </form>
            </>
          </ModalShell>
        )}
      </AnimatePresence>
    </div>
  );
}
