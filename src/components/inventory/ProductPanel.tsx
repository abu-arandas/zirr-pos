import { useEffect, useRef, type FormEvent } from 'react';
import type { TFunction } from 'i18next';
import { Check, Image as ImageIcon, Layers, PackagePlus, X } from 'lucide-react';
import type {
  Category,
  ModifierGroup,
  Product,
  ProductVariant,
  StoreSettings,
  VariantType,
} from '../../types';
import { VariantsEditor } from './VariantsEditor';
import { ModifiersEditor } from './ModifiersEditor';
import { useMoney } from '../../lib/useMoney';

export interface ProductPanelProps {
  t: TFunction;
  editingProduct: Product | null;
  categories: Category[];
  settings: StoreSettings;
  prodName: string;
  prodSku: string;
  prodCategory: string;
  prodPrice: string;
  prodCost: string;
  prodStock: string;
  prodMinStock: string;
  prodImage: string;
  productPreviewUrl: string;
  prodVariantTypes: VariantType[];
  prodVariants: ProductVariant[];
  prodModifierGroups: ModifierGroup[];
  onNameChange(value: string): void;
  onSkuChange(value: string): void;
  onCategoryChange(value: string): void;
  onPriceChange(value: string): void;
  onCostChange(value: string): void;
  onStockChange(value: string): void;
  onMinStockChange(value: string): void;
  onImageChange(value: string): void;
  onVariantsChange(variantTypes: VariantType[], variants: ProductVariant[]): void;
  onModifierGroupsChange(groups: ModifierGroup[]): void;
  onClose(): void;
  onSubmit(event: FormEvent): void;
}

/**
 * A product's form, beside the list instead of on top of it, so the next product is one tap away: identity,
 * pricing, stock levels, variants and image. Fully controlled: every field's state lives in Inventory.
 */
export function ProductPanel({
  t,
  editingProduct,
  categories,
  settings,
  prodName,
  prodSku,
  prodCategory,
  prodPrice,
  prodCost,
  prodStock,
  prodMinStock,
  prodImage,
  productPreviewUrl,
  prodVariantTypes,
  prodVariants,
  prodModifierGroups,
  onNameChange,
  onSkuChange,
  onCategoryChange,
  onPriceChange,
  onCostChange,
  onStockChange,
  onMinStockChange,
  onImageChange,
  onVariantsChange,
  onModifierGroupsChange,
  onClose,
  onSubmit,
}: ProductPanelProps) {
  const { amount: fmtAmount, step: moneyStep } = useMoney();

  // On a varianted product the stock box is the read-only sum of the matrix
  // below it. Leaving it editable would offer the operator a number that the
  // next variant edit silently overwrites.
  const stockIsDerived = prodVariants.length > 0;

  // A new product starts at its name. One being edited starts at the panel itself, so that the keyboard is in it
  // and no field looks as if it were chosen.
  const panelRef = useRef<HTMLElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const productId = editingProduct?.id;
  useEffect(() => {
    (productId ? panelRef.current : nameRef.current)?.focus({ preventScroll: true });
  }, [productId]);

  return (
    <aside
      id="product-panel"
      ref={panelRef}
      tabIndex={-1}
      aria-labelledby="product-form-title"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        onClose();
      }}
      className="w-96 xl:w-104 shrink-0 flex flex-col overflow-hidden rounded-card border border-border bg-card shadow-2xs focus:outline-none max-md:fixed max-md:inset-0 max-md:z-40 max-md:w-auto"
    >
      <div className="ps-4 pe-2 py-2 border-b border-border flex justify-between items-center gap-2">
        <h3 id="product-form-title" className="section-title min-w-0 truncate">
          {editingProduct ? editingProduct.name : t('inventory.addNewProduct')}
        </h3>
        <button
          onClick={onClose}
          aria-label={t('inventory.cancel')}
          className="icon-btn hover:text-foreground hover:bg-secondary"
        >
          <X size={16} />
        </button>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col overflow-hidden flex-1">
        <div className="p-4 space-y-5 overflow-y-auto">
          {/* Basic information */}
          <div>
            <h4 className="section-title mb-3 flex items-center gap-2 border-b border-border/60 pb-2">
              <Layers size={14} className="text-muted-foreground" /> {t('inventory.sectionBasics')}
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div className="col-span-2">
                <label htmlFor="form-prod-name" className="label block mb-1.5">
                  {t('inventory.productName')}
                </label>
                <input
                  ref={nameRef}
                  id="form-prod-name"
                  type="text"
                  required
                  placeholder={t('inventory.productNamePlaceholder')}
                  value={prodName}
                  onChange={(e) => onNameChange(e.target.value)}
                  className="field w-full"
                />
              </div>

              <div>
                <label htmlFor="form-prod-sku" className="label block mb-1.5">
                  {t('inventory.skuCode')}
                </label>
                <input
                  id="form-prod-sku"
                  type="text"
                  required
                  placeholder={t('inventory.skuPlaceholder')}
                  value={prodSku}
                  onChange={(e) => onSkuChange(e.target.value)}
                  className="field w-full"
                />
              </div>

              <div>
                <label htmlFor="form-prod-category" className="label block mb-1.5">
                  {t('inventory.category').replace(':', ' *')}
                </label>
                <select
                  id="form-prod-category"
                  value={prodCategory}
                  onChange={(e) => onCategoryChange(e.target.value)}
                  className="field w-full"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Financials & Stock */}
          <div>
            <h4 className="section-title mb-3 flex items-center gap-2 border-b border-border/60 pb-2">
              <PackagePlus size={14} className="text-muted-foreground" />{' '}
              {t('inventory.sectionFinancials')}
            </h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="form-prod-price" className="label block mb-1.5">
                  {t('inventory.sellPrice')} ({settings.currency.trim()}) *
                </label>
                <input
                  id="form-prod-price"
                  type="number"
                  step={moneyStep}
                  min="0"
                  required
                  placeholder={fmtAmount(0)}
                  value={prodPrice}
                  onChange={(e) => onPriceChange(e.target.value)}
                  className="field w-full"
                />
              </div>

              <div>
                <label htmlFor="form-prod-cost" className="label block mb-1.5">
                  {t('inventory.costPrice')} ({settings.currency.trim()}) *
                </label>
                <input
                  id="form-prod-cost"
                  type="number"
                  step={moneyStep}
                  min="0"
                  required
                  placeholder={fmtAmount(0)}
                  value={prodCost}
                  onChange={(e) => onCostChange(e.target.value)}
                  className="field w-full"
                />
              </div>

              <div>
                <label htmlFor="form-prod-stock" className="label block mb-1.5">
                  {t('inventory.inStockCount')}
                </label>
                <input
                  id="form-prod-stock"
                  type="number"
                  min="0"
                  required
                  placeholder="0"
                  value={prodStock}
                  readOnly={stockIsDerived}
                  aria-describedby={stockIsDerived ? 'form-prod-stock-derived' : undefined}
                  onChange={(e) => onStockChange(e.target.value)}
                  className={`field w-full ${stockIsDerived ? 'opacity-60 cursor-not-allowed' : ''}`}
                />
                {stockIsDerived && (
                  <p id="form-prod-stock-derived" className="text-xs text-muted-foreground mt-1">
                    {t('inventory.variantStockHint')}
                  </p>
                )}
              </div>

              <div>
                <label htmlFor="form-prod-minstock" className="label block mb-1.5">
                  {t('inventory.lowStockAlert')}
                </label>
                <input
                  id="form-prod-minstock"
                  type="number"
                  min="0"
                  placeholder="5"
                  value={prodMinStock}
                  onChange={(e) => onMinStockChange(e.target.value)}
                  className="field w-full"
                />
              </div>
            </div>
          </div>

          {/* Variants */}
          <VariantsEditor
            t={t}
            baseSku={prodSku}
            variantTypes={prodVariantTypes}
            variants={prodVariants}
            onChange={onVariantsChange}
          />

          {/* Modifiers & Add-ons */}
          <ModifiersEditor
            t={t}
            settings={settings}
            modifierGroups={prodModifierGroups}
            onChange={onModifierGroupsChange}
          />

          {/* Asset settings */}
          <div>
            <h4 className="section-title mb-3 flex items-center gap-2 border-b border-border/60 pb-2">
              <ImageIcon size={14} className="text-muted-foreground" />{' '}
              {t('inventory.sectionMedia')}
            </h4>
            <label htmlFor="form-prod-image" className="label block mb-1.5">
              {t('inventory.productImageOptional')}
            </label>
            <div className="flex items-center gap-3">
              <div className="size-16 rounded-card bg-secondary border border-border flex items-center justify-center overflow-hidden shrink-0">
                {productPreviewUrl ? (
                  <img
                    src={productPreviewUrl}
                    alt={t('inventory.imagePreview')}
                    className="size-full object-cover"
                  />
                ) : (
                  <ImageIcon className="text-muted-foreground" size={24} />
                )}
              </div>
              <input
                id="form-prod-image"
                type="url"
                placeholder={t('inventory.imageUrlPlaceholder')}
                value={prodImage}
                onChange={(e) => onImageChange(e.target.value)}
                className="field w-full"
              />
            </div>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-border flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary">
            {t('inventory.cancel')}
          </button>
          <button type="submit" id="form-submit-prod-btn" className="btn-primary flex-1">
            <Check size={14} />
            <span>{t('inventory.saveCatalogItem')}</span>
          </button>
        </div>
      </form>
    </aside>
  );
}
