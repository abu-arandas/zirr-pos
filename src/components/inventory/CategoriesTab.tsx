import { Edit2, Plus, Trash2, Tags } from 'lucide-react';
import type { TFunction } from 'i18next';
import { categoryTone } from '../../lib/categoryColor';
import type { Category, Product } from '../../types';
import { askConfirmation } from '../../lib/utils/ui';
import { EmptyState } from '../shared/EmptyState';

export interface InventoryCategoriesTabProps {
  t: TFunction;
  products: Product[];
  categories: Category[];
  onAddCategory(): void;
  onEditCategory(category: Category): void;
  onDeleteCategory(id: string): void;
}

/**
 * Inventory's categories tab: every category in the colour its products have on
 * the register, with how many there are, and the controls to add, change or
 * delete one.
 */
export function InventoryCategoriesTab({
  t,
  products,
  categories,
  onAddCategory,
  onEditCategory,
  onDeleteCategory,
}: InventoryCategoriesTabProps) {
  if (categories.length === 0) {
    return (
      <EmptyState
        icon={Tags}
        text={t('inventory.noCategories')}
        action={{ label: t('inventory.addCategory'), onClick: onAddCategory }}
        className="flex-1"
      />
    );
  }

  return (
    <div
      id="categories-tab-content"
      className="flex-1 grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] content-start gap-3 overflow-y-auto pb-6"
    >
      {categories.map((cat) => {
        const productCount = products.filter((p) => p.category === cat.id).length;
        return (
          <div
            key={cat.id}
            id={`cat-card-${cat.id}`}
            className={`tinted ${categoryTone(cat.color)} rounded-card p-3 min-h-28 flex flex-col justify-between`}
          >
            <p className="tone-text font-semibold">{cat.name}</p>
            <div className="flex items-center justify-between">
              <span className="text-sm text-foreground">
                {t('inventory.productCount', { count: productCount })}
              </span>
              <span className="flex">
                <button
                  id={`edit-cat-${cat.id}`}
                  onClick={() => onEditCategory(cat)}
                  aria-label={t('inventory.editCategory')}
                  className="icon-btn hover:text-foreground hover:bg-muted"
                >
                  <Edit2 size={14} />
                </button>
                <button
                  id={`del-cat-${cat.id}`}
                  disabled={productCount > 0}
                  onClick={async () => {
                    if (
                      await askConfirmation(
                        t('inventory.deleteCategoryConfirm', { name: cat.name }),
                      )
                    )
                      onDeleteCategory(cat.id);
                  }}
                  aria-label={
                    productCount > 0
                      ? t('inventory.cannotDeleteCategory')
                      : t('inventory.deleteCategory')
                  }
                  className="icon-btn hover:text-bad hover:bg-muted disabled:opacity-25"
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
          </div>
        );
      })}

      <button
        type="button"
        className="border border-dashed border-border rounded-card min-h-28 flex flex-col justify-center items-center gap-2 text-sm font-medium hover:border-foreground/40 hover:bg-muted/30 transition-colors"
        onClick={() => onAddCategory()}
      >
        <Plus size={20} />
        {t('inventory.addCategory')}
      </button>
    </div>
  );
}
