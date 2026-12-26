import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Edit2,
  Image as ImageIcon,
  Search,
  Trash2,
  Package,
} from 'lucide-react';
import type { TFunction } from 'i18next';
import type { Category, Product, StoreSettings } from '../../types';
import { categoryTone } from '../../lib/categoryColor';
import { askConfirmation } from '../../lib/utils/ui';
import { safeImageUrl } from '../../lib/imageUrl';
import { useSettingsStore } from '../../stores/settingsStore';

import { useMoney } from '../../lib/useMoney';
import { EmptyState } from '../shared/EmptyState';
type ProductSortField = 'name' | 'stock' | 'price' | 'sku';
type StockFilter = 'all' | 'low' | 'out';

export interface InventoryProductsTabProps {
  t: TFunction;
  products: Product[];
  categories: Category[];
  settings: StoreSettings;
  searchQuery: string;
  onSearchQueryChange(value: string): void;
  selectedCategory: string;
  onSelectedCategoryChange(value: string): void;
  stockFilter: StockFilter;
  onStockFilterChange(value: StockFilter): void;
  sortBy: ProductSortField;
  sortOrder: 'asc' | 'desc';
  sortedAndFilteredProducts: Product[];
  onToggleSort(field: ProductSortField): void;
  /** The product open in the panel beside the list. */
  editingId: string | null;
  onEditProduct(product: Product): void;
  onDeleteProduct(id: string): void;
  onAddProduct(): void;
}

/**
 * Inventory's products tab: the searchable, filterable catalog table with
 * its stock summary.
 */
export function InventoryProductsTab({
  t,
  products,
  categories,
  settings,
  searchQuery,
  onSearchQueryChange,
  selectedCategory,
  onSelectedCategoryChange,
  stockFilter,
  onStockFilterChange,
  sortBy,
  sortOrder,
  sortedAndFilteredProducts,
  onToggleSort,
  editingId,
  onEditProduct,
  onDeleteProduct,
  onAddProduct,
}: InventoryProductsTabProps) {
  const { amount: fmtAmount } = useMoney();

  const showProductImages = useSettingsStore((s) => s.showProductImages);
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  return (
    <div className="@container flex-1 min-w-0 flex flex-col overflow-hidden">
      {/* Filter Bar */}
      <div
        id="inventory-filters"
        className="p-3 rounded-card border border-border bg-card mb-4 shrink-0 flex flex-wrap gap-3 items-center"
      >
        {/* Search */}
        <div className="flex-1 min-w-48 relative flex items-center">
          <Search
            size={14}
            className="absolute inset-s-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <input
            id="inventory-search-input"
            type="text"
            aria-label={t('inventory.searchProducts')}
            placeholder={t('inventory.searchProducts')}
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            className="field w-full ps-8 pe-3"
          />
        </div>

        {/* Select Category */}
        <div className="flex items-center gap-2">
          <label htmlFor="filter-category-select" className="label">
            {t('inventory.category')}
          </label>
          <select
            id="filter-category-select"
            value={selectedCategory}
            onChange={(e) => onSelectedCategoryChange(e.target.value)}
            className="field cursor-pointer"
          >
            <option value="all">{t('inventory.allCategories')}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Stock status filter */}
        <div className="flex items-center gap-2">
          <span className="label">{t('inventory.stockLevel')}</span>
          <div className="flex bg-muted/60 p-0.5 rounded-control border border-border">
            <button
              onClick={() => onStockFilterChange('all')}
              className={`px-3 py-1 rounded-control text-xs font-medium transition-colors ${
                stockFilter === 'all' ? 'chosen' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('inventory.all')}
            </button>
            <button
              onClick={() => onStockFilterChange('low')}
              className={`px-3 py-1 rounded-control text-xs font-medium transition-colors ${
                stockFilter === 'low' ? 'chosen' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('inventory.low')}
            </button>
            <button
              onClick={() => onStockFilterChange('out')}
              className={`px-3 py-1 rounded-control text-xs font-medium transition-colors ${
                stockFilter === 'out' ? 'chosen' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('inventory.out')}
            </button>
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div
        id="inventory-table-container"
        className="flex-1 bg-card rounded-card border border-border shadow-2xs overflow-hidden flex flex-col"
      >
        <div className="flex-1 overflow-y-auto">
          <table id="inventory-table" className="w-full text-start border-collapse table-fixed">
            <thead>
              <tr className="label bg-muted border-b border-border sticky top-0 z-10">
                <th className="py-3 px-4 text-start">{t('inventory.productDetails')}</th>
                <th
                  className="p-3 w-28 @max-4xl:hidden"
                  aria-sort={
                    sortBy === 'sku'
                      ? sortOrder === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    onClick={() => onToggleSort('sku')}
                    className="flex items-center gap-1.5 hover:text-foreground transition-colors"
                  >
                    {t('inventory.sku')} <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="p-3 w-36 text-start @max-2xl:hidden">
                  {t('inventory.category').replace(':', '')}
                </th>
                <th
                  className="p-3 w-28 text-end"
                  aria-sort={
                    sortBy === 'price'
                      ? sortOrder === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    onClick={() => onToggleSort('price')}
                    className="flex items-center gap-1.5 hover:text-foreground transition-colors justify-end w-full"
                  >
                    {t('inventory.price')} <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="p-3 w-28 text-end @max-2xl:hidden">{t('inventory.cost')}</th>
                <th className="p-3 w-20 text-end @max-4xl:hidden">{t('inventory.margin')}</th>
                <th
                  className="py-3 px-2 w-24 text-center"
                  aria-sort={
                    sortBy === 'stock'
                      ? sortOrder === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    onClick={() => onToggleSort('stock')}
                    className="flex items-center gap-1.5 hover:text-foreground transition-colors justify-center w-full"
                  >
                    {t('inventory.stock')} <ArrowUpDown size={11} />
                  </button>
                </th>
                <th className="p-3 w-28 text-center">{t('inventory.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-sm text-foreground">
              {sortedAndFilteredProducts.map((prod) => {
                const isLow = prod.stock <= prod.minStock && prod.stock > 0;
                const isOut = prod.stock <= 0;
                const margin = prod.price > 0 ? ((prod.price - prod.cost) / prod.price) * 100 : 0;

                return (
                  <tr
                    key={prod.id}
                    id={`inventory-row-${prod.id}`}
                    // The whole row opens the product. The pencil does the same for a keyboard.
                    onClick={() => onEditProduct(prod)}
                    className={`h-16 cursor-pointer transition-colors ${
                      prod.id === editingId
                        ? 'bg-primary/10'
                        : `hover:bg-muted/40 ${isOut ? 'bg-bad/5' : isLow ? 'bg-warn/5' : ''}`
                    }`}
                  >
                    <td className="px-4">
                      <div className="flex items-center gap-3">
                        {showProductImages && (
                          <div className="size-10 rounded-control bg-muted border border-border/50 overflow-hidden shrink-0 flex items-center justify-center">
                            {safeImageUrl(prod.image) ? (
                              <img
                                src={safeImageUrl(prod.image)}
                                alt={prod.name}
                                className="size-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <ImageIcon className="text-muted-foreground" size={16} />
                            )}
                          </div>
                        )}
                        <div className="min-w-0">
                          <span className="font-semibold block truncate">{prod.name}</span>
                          <span className="text-xs text-muted-foreground block truncate mt-0.5">
                            <span className="@4xl:hidden">{prod.sku} · </span>
                            {t('inventory.thresholdAlert')}: {prod.minStock}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 truncate text-muted-foreground @max-4xl:hidden">
                      {prod.sku}
                    </td>
                    <td className="p-3 @max-2xl:hidden">
                      <span
                        className={`badge ${categoryTone(categoryById.get(prod.category)?.color)} max-w-full`}
                      >
                        <span className="truncate">
                          {categoryById.get(prod.category)?.name ?? t('inventory.noCategory')}
                        </span>
                      </span>
                    </td>
                    <td className="p-3 font-semibold text-foreground text-end num">
                      {settings.currency}
                      {fmtAmount(prod.price)}
                    </td>
                    <td className="p-3 text-muted-foreground text-end num @max-2xl:hidden">
                      {settings.currency}
                      {fmtAmount(prod.cost)}
                    </td>
                    <td className="p-3 text-end font-medium @max-4xl:hidden">
                      <span className={margin >= 50 ? 'text-good' : 'text-muted-foreground'}>
                        {margin.toFixed(0)}%
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-center">
                      <div className="flex flex-col items-center justify-center">
                        <div className={`badge ${isOut ? 'badge-bad' : isLow ? 'badge-warn' : ''}`}>
                          {isOut || isLow ? <AlertTriangle size={11} /> : null}
                          {prod.stock}
                        </div>
                      </div>
                    </td>
                    <td className="px-2" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center">
                        <button
                          onClick={() => onEditProduct(prod)}
                          aria-label={t('inventory.editCatalogProduct')}
                          className="icon-btn hover:text-foreground hover:bg-muted"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          id={`del-prod-${prod.id}`}
                          onClick={async () => {
                            if (
                              await askConfirmation(
                                t('inventory.deleteConfirm', { name: prod.name }),
                              )
                            )
                              onDeleteProduct(prod.id);
                          }}
                          aria-label={t('inventory.deleteProduct')}
                          className="icon-btn hover:text-bad hover:bg-muted"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {sortedAndFilteredProducts.length === 0 && (
            <EmptyState
              icon={Package}
              text={t(
                products.length === 0
                  ? 'inventory.noProductsRegistered'
                  : 'inventory.noProductMatches',
              )}
              action={
                products.length === 0
                  ? { label: t('inventory.addProduct'), onClick: onAddProduct }
                  : {
                      label: t('common.clearFilters'),
                      onClick: () => {
                        onSearchQueryChange('');
                        onSelectedCategoryChange('all');
                        onStockFilterChange('all');
                      },
                    }
              }
            />
          )}
        </div>
        {/* Table Footer Stats */}
        <div className="px-4 py-2 border-t border-border bg-muted/20 text-xs text-muted-foreground flex justify-between items-center">
          <span>
            {t('inventory.activeSkus')}:{' '}
            <strong className="text-foreground ms-1">{products.length}</strong>
          </span>
          <span className="flex items-center gap-5">
            <span className="flex items-center gap-1.5">
              <span className="dot text-warn"></span>
              {t('inventory.lowStock')}:{' '}
              <strong className="text-foreground ms-1">
                {products.filter((p) => p.stock <= p.minStock && p.stock > 0).length}
              </strong>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="dot text-bad"></span>
              {t('inventory.outOfStock')}:{' '}
              <strong className="text-foreground ms-1">
                {products.filter((p) => p.stock <= 0).length}
              </strong>
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}
