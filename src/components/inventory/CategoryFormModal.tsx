import type { FormEvent, Ref } from 'react';
import type { TFunction } from 'i18next';
import { X } from 'lucide-react';
import { CATEGORY_HUES, categoryColor, type CategoryHue } from '../../lib/categoryColor';
import type { Category } from '../../types';
import { ModalShell } from '../shared/ModalShell';

export interface CategoryFormModalProps {
  t: TFunction;
  modalRef: Ref<HTMLDivElement>;
  /** The category being changed, or null for a new one. */
  editing: Category | null;
  name: string;
  hue: CategoryHue;
  onNameChange(value: string): void;
  onHueChange(value: CategoryHue): void;
  onClose(): void;
  onSubmit(event: FormEvent): void;
}

/**
 * Dialog for a category's name and the colour its products have on the register.
 */
export function CategoryFormModal({
  t,
  modalRef,
  editing,
  name,
  hue,
  onNameChange,
  onHueChange,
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
          {editing ? t('inventory.editCategory') : t('inventory.addNewCategory')}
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
            data-autofocus
            type="text"
            required
            placeholder={t('inventory.categoryNamePlaceholder')}
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            className="field w-full"
          />
        </div>

        <div>
          <span className="label block mb-2">{t('inventory.visualThemeColor')}</span>
          <div className="grid grid-cols-3 gap-2">
            {CATEGORY_HUES.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => onHueChange(option)}
                aria-pressed={hue === option}
                className={`rounded-control border flex items-center justify-center ${
                  hue === option ? 'chosen' : 'border-border hover:bg-secondary/50'
                }`}
              >
                <span className={categoryColor(option)}>
                  <span className="dot" />
                  {t(`inventory.color_${option}`)}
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
