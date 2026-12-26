import type { FormEvent, Ref } from 'react';
import { ModalShell } from '../shared/ModalShell';
import type { TFunction } from 'i18next';
import { X } from 'lucide-react';

export interface SupplierFormModalProps {
  t: TFunction;
  modalRef: Ref<HTMLDivElement>;
  supName: string;
  supContact: string;
  supPhone: string;
  supEmail: string;
  onNameChange(value: string): void;
  onContactChange(value: string): void;
  onPhoneChange(value: string): void;
  onEmailChange(value: string): void;
  onClose(): void;
  onSubmit(event: FormEvent): void;
}

/**
 * Dialog for creating a supplier and its contact details.
 */
export function SupplierFormModal({
  t,
  modalRef,
  supName,
  supContact,
  supPhone,
  supEmail,
  onNameChange,
  onContactChange,
  onPhoneChange,
  onEmailChange,
  onClose,
  onSubmit,
}: SupplierFormModalProps) {
  return (
    <ModalShell
      modalRef={modalRef}
      titleId="supplier-form-title"
      className="max-w-sm w-full rounded-window border border-border bg-card shadow-lg overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-border bg-card flex items-center justify-between">
        <h3 id="supplier-form-title" className="page-title">
          {t('inventory.addSupplier')}
        </h3>
        <button
          onClick={onClose}
          aria-label={t('inventory.cancel')}
          className="icon-btn hover:text-foreground hover:bg-secondary"
        >
          <X size={16} />
        </button>
      </div>
      <form onSubmit={onSubmit} className="p-6 space-y-4">
        <div>
          <label htmlFor="supplier-name" className="label block mb-1.5">
            {t('inventory.supplierCompany')} *
          </label>
          <input
            id="supplier-name"
            type="text"
            required
            value={supName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder={t('inventory.supplierName')}
            className="field w-full"
          />
        </div>
        <div>
          <label htmlFor="supplier-contact" className="label block mb-1.5">
            {t('inventory.supplierContactPerson')}
          </label>
          <input
            id="supplier-contact"
            type="text"
            value={supContact}
            onChange={(e) => onContactChange(e.target.value)}
            placeholder={t('inventory.supplierContact')}
            className="field w-full"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="supplier-phone" className="label block mb-1.5">
              {t('inventory.supplierPhone')}
            </label>
            <input
              id="supplier-phone"
              type="tel"
              value={supPhone}
              onChange={(e) => onPhoneChange(e.target.value)}
              placeholder={t('inventory.phoneNumber')}
              className="field w-full"
            />
          </div>
          <div>
            <label htmlFor="supplier-email" className="label block mb-1.5">
              {t('inventory.supplierEmail')}
            </label>
            <input
              id="supplier-email"
              type="email"
              value={supEmail}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder={t('inventory.emailAddress')}
              className="field w-full"
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-4 border-t border-border mt-4">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t('inventory.cancel')}
          </button>
          <button type="submit" className="btn-primary">
            {t('inventory.saveSupplier')}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
