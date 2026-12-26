import type { FormEvent, Ref } from 'react';
import { ModalShell } from '../shared/ModalShell';
import type { TFunction } from 'i18next';
import { X } from 'lucide-react';

export interface CategoryColorOption {
  class: string;
  label: string;
}
export interface CategoryFormModalProps {
  t: TFunction;
  modalRef: Ref<HTMLDivElement>;
  categoryColors: readonly CategoryColorOption[];
  newCatName: string;
  newCatColor: string;
  onNameChange(value: string): void;
  onColorChange(value: string): void;
  onClose(): void;
  onSubmit(event: FormEvent): void;
}

/**
 * Dialog for naming a new category and picking its colour.
 */
export function CategoryFormModal({
  t,
  modalRef,
  categoryColors,
  newCatName,
  newCatColor,
  onNameChange,
  onColorChange,
  onClose,
  onSubmit,
}: CategoryFormModalProps) {
  return (
    <ModalShell
      id="category-form-modal"
      modalRef={modalRef}
      titleId="category-form-title"
      className="max-w-sm w-full p-6 space-y-5 rounded-window border border-border bg-card shadow-lg"
    >
      <div className="flex justify-between items-center">
        <h3 id="category-form-title" className="page-title">
          {t('inventory.addNewCategory')}
        </h3>
        <button
          onClick={onClose}
          aria-label={t('inventory.cancel')}
          className="icon-btn hover:text-foreground hover:bg-secondary"
        >
          <X size={16} />
        </button>
      </div>

      <form onSubmit={onSubmit} className="space-y-5">
        <div>
          <label htmlFor="new-cat-name-input" className="label block mb-1.5">
            {t('inventory.categoryName')}
          </label>
          <input
            id="new-cat-name-input"
            type="text"
            required
            placeholder={t('inventory.categoryNamePlaceholder')}
            value={newCatName}
            onChange={(e) => onNameChange(e.target.value)}
            className="field w-full"
          />
        </div>

        <div>
          <label className="label block mb-2">{t('inventory.visualThemeColor')}</label>
          <div className="grid grid-cols-3 gap-2">
            {categoryColors.map((colorOption) => (
              <button
                key={colorOption.label}
                type="button"
                onClick={() => onColorChange(colorOption.class)}
                className={`py-2 rounded-control border flex flex-col items-center gap-1.5 transition-all text-xs font-medium ${
                  newCatColor === colorOption.class
                    ? 'chosen'
                    : 'border-border bg-background text-muted-foreground hover:bg-secondary/50'
                }`}
              >
                <span className={colorOption.class}>
                  <span className="dot" />
                  {t(`inventory.color_${colorOption.label}`)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t border-border">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t('inventory.cancel')}
          </button>
          <button type="submit" className="btn-primary">
            {t('inventory.saveCategory')}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
