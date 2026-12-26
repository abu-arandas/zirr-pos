import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X, Check, Pencil, Armchair } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useTranslation } from 'react-i18next';
import { DiningTable, Tab } from '../types';
import { useTableStore } from '../stores/tableStore';
import { useTabStore } from '../stores/tabStore';
import { tabOfTable, tabTotal } from '../lib/tabs';
import { useSettingsStore } from '../stores/settingsStore';
import { notify, askConfirmation } from '../lib/utils/ui';
import { useModalA11y } from '../lib/useModalA11y';
import { ModalShell } from './shared/ModalShell';

import { TablePanel } from './tables/TablePanel';
import { TableTile } from './tables/TableTile';
import { DEFAULT_SECTION, minutesTaken } from './tables/tableState';
import { EmptyState } from './shared/EmptyState';

interface TableManagementProps {
  /** Opens the register to take an order for this table. */
  onOrder: (table: DiningTable) => void;
  /** Opens the register on the payment of this bill. */
  onPay: (bill: Tab) => void;
}

/**
 * The floor: every table by hall, coloured by how it stands. Pressing one opens its bill beside the floor, so
 * that the other tables stay in view.
 */
export function TableManagement({ onOrder, onPay }: TableManagementProps) {
  const { t } = useTranslation();
  const sectionLabel = (section: string) =>
    section === DEFAULT_SECTION ? t('tables.mainHall') : section;
  const tables = useTableStore((s) => s.tables);
  const tabs = useTabStore((s) => s.tabs);
  const occupyTable = useTableStore((s) => s.occupyTable);
  const releaseTable = useTableStore((s) => s.releaseTable);
  const requestBill = useTableStore((s) => s.requestBill);
  const reserveTable = useTableStore((s) => s.reserveTable);
  const addTable = useTableStore((s) => s.addTable);
  const deleteTable = useTableStore((s) => s.deleteTable);
  const settings = useSettingsStore((s) => s.settings);

  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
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

  const sections = useMemo(
    () => [...new Set(tables.map((table) => table.section || DEFAULT_SECTION))],
    [tables],
  );

  const floor = useMemo(
    () =>
      tables.map((table) => {
        const bill = tabOfTable(tabs, table.id);
        return {
          table,
          bill,
          total: bill ? tabTotal(bill, settings) : 0,
          minutes: minutesTaken(table, now),
        };
      }),
    [tables, tabs, settings, now],
  );
  const shownSections = sections.filter((name) => ['all', name].includes(selectedSection));
  const selected = floor.find(({ table }) => table.id === selectedTableId);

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

        <div className="flex items-center gap-2">
          <button
            id="edit-tables-btn"
            onClick={() => {
              setIsEditing(!isEditing);
              setSelectedTableId(null);
            }}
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

      {/* The halls to choose from, once there is more than one, and how the tables stand. */}
      <div className="px-6 py-2 border-b border-border/70 bg-card/30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {sections.length > 1 &&
            ['all', ...sections].map((sec) => (
              <button
                key={sec}
                onClick={() => setSelectedSection(sec)}
                aria-pressed={selectedSection === sec}
                className={`px-3 rounded-control text-sm font-medium transition-colors ${
                  selectedSection === sec
                    ? 'chosen'
                    : 'bg-card border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {sec === 'all' ? t('tables.allSections') : sectionLabel(sec)}
              </button>
            ))}
        </div>
        <dl className="flex flex-wrap items-center gap-x-4 gap-y-1 py-1 text-xs text-muted-foreground">
          {(
            [
              ['statAvailable', stats.available, 'text-good'],
              ['statOccupied', stats.occupied, 'text-primary'],
              ['statBill', stats.billRequested, 'text-warn'],
              ['statReserved', stats.reserved, 'text-muted-foreground'],
            ] as const
          ).map(([key, count, colour]) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className={`dot ${colour}`} />
              <dt>{t(`tables.${key}`)}</dt>
              <dd className="num font-semibold text-foreground">{count}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="flex-1 min-h-0 flex">
        <div id="tables-floor" className="flex-1 min-w-0 overflow-y-auto p-6 space-y-6 bg-muted/10">
          {tables.length === 0 && (
            <EmptyState
              icon={Armchair}
              text={t('tables.emptyFloor')}
              action={{ label: t('tables.addTable'), onClick: () => setModalOpen(true) }}
              className="h-full"
            />
          )}
          {shownSections.map((section) => (
            <section key={section} aria-label={sectionLabel(section)} className="space-y-3">
              <h2 className="section-title">{sectionLabel(section)}</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(10rem,100%),1fr))] gap-3">
                {floor
                  .filter(({ table }) => (table.section || DEFAULT_SECTION) === section)
                  .map((entry) =>
                    isEditing ? (
                      <div
                        key={entry.table.id}
                        className="min-h-28 flex flex-col justify-between gap-2 rounded-card border border-border bg-card p-3"
                      >
                        <span className="text-lg font-semibold leading-tight line-clamp-2">
                          {entry.table.name}
                        </span>
                        <button
                          onClick={async () => {
                            const { id, name } = entry.table;
                            if (await askConfirmation(t('tables.deleteConfirm', { name }))) {
                              deleteTable(id);
                            }
                          }}
                          aria-label={`${t('tables.deleteTable')} — ${entry.table.name}`}
                          className="flex items-center justify-center gap-1.5 rounded-control border border-bad/30 text-sm font-medium text-bad hover:bg-bad/10"
                        >
                          <Trash2 size={16} />
                          {t('tables.deleteTable')}
                        </button>
                      </div>
                    ) : (
                      <TableTile
                        key={entry.table.id}
                        {...entry}
                        isSelected={entry.table.id === selectedTableId}
                        onSelect={() => setSelectedTableId(entry.table.id)}
                      />
                    ),
                  )}
              </div>
            </section>
          ))}
        </div>

        {selected && (
          <TablePanel
            {...selected}
            section={sectionLabel(selected.table.section || DEFAULT_SECTION)}
            settings={settings}
            onClose={() => setSelectedTableId(null)}
            onSeatAndOrder={() => {
              occupyTable(selected.table.id);
              onOrder(selected.table);
            }}
            onOrder={() => onOrder(selected.table)}
            onRequestBill={() => requestBill(selected.table.id)}
            onPay={onPay}
            onReserve={() => reserveTable(selected.table.id)}
            onSeat={() => occupyTable(selected.table.id)}
            onFree={() => releaseTable(selected.table.id)}
          />
        )}
      </div>

      {/* Modal: Add Table */}
      <AnimatePresence>
        {modalOpen && (
          <ModalShell
            id="add-table-modal"
            modalRef={addTableModalRef}
            titleId="add-table-title"
            className="w-full max-w-sm p-6"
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
