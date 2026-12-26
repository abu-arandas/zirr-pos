import { Mail, Phone, Trash2, Truck, User } from 'lucide-react';
import type { TFunction } from 'i18next';
import type { Supplier } from '../../types';
import { askConfirmation } from '../../lib/utils/ui';
import { InventoryTable } from './InventoryTable';
import { EmptyState } from '../shared/EmptyState';

export interface InventorySuppliersTabProps {
  t: TFunction;
  suppliers: Supplier[];
  onDeleteSupplier(id: string): void;
  onAddSupplier(): void;
}

/**
 * Inventory's suppliers tab: who the store buys from, and how to reach them.
 */
export function InventorySuppliersTab({
  t,
  suppliers,
  onDeleteSupplier,
  onAddSupplier,
}: InventorySuppliersTabProps) {
  return (
    <InventoryTable
      header={
        <>
          <th className="py-4 px-6">{t('inventory.supplierName').replace(' *', '')}</th>
          <th className="p-4">{t('inventory.supplierContact')}</th>
          <th className="p-4">{t('inventory.phoneNumber')}</th>
          <th className="p-4">{t('inventory.emailAddress')}</th>
          <th className="py-4 px-6 text-end">{t('inventory.actions')}</th>
        </>
      }
    >
      {suppliers.length === 0 ? (
        <tr>
          <td colSpan={5}>
            <EmptyState
              icon={Truck}
              text={t('inventory.noSuppliers')}
              action={{ label: t('inventory.addSupplier'), onClick: onAddSupplier }}
            />
          </td>
        </tr>
      ) : (
        suppliers.map((sup) => (
          <tr
            key={sup.id}
            className="hover:bg-muted/40 transition-colors group border-b border-border/50"
          >
            <td className="py-3 px-4">
              <div className="flex items-center gap-3">
                <div className="size-8 rounded-control bg-secondary border border-border flex items-center justify-center text-foreground shrink-0">
                  <Truck size={14} />
                </div>
                <span className="font-medium text-foreground text-sm">{sup.name}</span>
              </div>
            </td>
            <td className="py-3 px-4 text-muted-foreground text-sm">
              <div className="flex items-center gap-2">
                <User size={13} className="text-muted-foreground/70" />
                {sup.contact || '—'}
              </div>
            </td>
            <td className="py-3 px-4 text-muted-foreground text-xs">
              <div className="flex items-center gap-2">
                <Phone size={13} className="text-muted-foreground/70" />
                {sup.phone || '—'}
              </div>
            </td>
            <td className="py-3 px-4 text-muted-foreground text-sm">
              <div className="flex items-center gap-2">
                <Mail size={13} className="text-muted-foreground/70" />
                {sup.email || '—'}
              </div>
            </td>
            <td className="py-3 px-4 text-end">
              <button
                onClick={async () => {
                  if (await askConfirmation(t('inventory.deleteSupplierConfirm'))) {
                    onDeleteSupplier(sup.id);
                  }
                }}
                aria-label={t('inventory.deleteSupplier')}
                className="icon-btn hover:text-bad hover:bg-bad/10"
              >
                <Trash2 size={14} />
              </button>
            </td>
          </tr>
        ))
      )}
    </InventoryTable>
  );
}
