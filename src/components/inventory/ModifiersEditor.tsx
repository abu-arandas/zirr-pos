import { useCallback } from 'react';
import { Plus, X, UtensilsCrossed, Trash2 } from 'lucide-react';
import type { TFunction } from 'i18next';
import type { ModifierGroup, ModifierOption, StoreSettings } from '../../types';
import { shortId } from '../../lib/utils/ids';
import { useMoney } from '../../lib/useMoney';

/** Props for {@link ModifiersEditor}. */
export interface ModifiersEditorProps {
  t: TFunction;
  settings: StoreSettings;
  modifierGroups: ModifierGroup[];
  onChange: (groups: ModifierGroup[]) => void;
}

/**
 * Back-office editor for a product's modifier groups (size, extras, doneness).
 *
 * Fully controlled: it never mutates `modifierGroups`, it hands a new array to
 * `onChange`, so the owning form keeps a single source of truth and its dirty
 * check keeps working.
 */
export function ModifiersEditor({ t, settings, modifierGroups, onChange }: ModifiersEditorProps) {
  const { amount: fmtAmount, step: moneyStep } = useMoney();
  const addGroup = useCallback(() => {
    const newGroup: ModifierGroup = {
      id: shortId(),
      name: '',
      minSelections: 0,
      maxSelections: 1,
      options: [{ id: shortId(), name: '', priceDelta: 0 }],
    };
    onChange([...modifierGroups, newGroup]);
  }, [modifierGroups, onChange]);

  const removeGroup = useCallback(
    (groupId: string) => {
      onChange(modifierGroups.filter((g) => g.id !== groupId));
    },
    [modifierGroups, onChange],
  );

  const updateGroup = useCallback(
    (groupId: string, patch: Partial<ModifierGroup>) => {
      onChange(modifierGroups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
    },
    [modifierGroups, onChange],
  );

  const addOption = useCallback(
    (groupId: string) => {
      onChange(
        modifierGroups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            options: [...g.options, { id: shortId(), name: '', priceDelta: 0 }],
          };
        }),
      );
    },
    [modifierGroups, onChange],
  );

  const updateOption = useCallback(
    (groupId: string, optionId: string, patch: Partial<ModifierOption>) => {
      onChange(
        modifierGroups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            options: g.options.map((opt) => (opt.id === optionId ? { ...opt, ...patch } : opt)),
          };
        }),
      );
    },
    [modifierGroups, onChange],
  );

  const removeOption = useCallback(
    (groupId: string, optionId: string) => {
      onChange(
        modifierGroups.map((g) => {
          if (g.id !== groupId) return g;
          return {
            ...g,
            options: g.options.filter((opt) => opt.id !== optionId),
          };
        }),
      );
    },
    [modifierGroups, onChange],
  );

  return (
    <div className="space-y-4 pt-2">
      <div className="flex items-center justify-between border-b border-border/60 pb-2">
        <h4 className="section-title flex items-center gap-2">
          <UtensilsCrossed size={14} className="text-muted-foreground" />
          {t('inventory.itemModifiers')}
        </h4>
        <button
          type="button"
          onClick={addGroup}
          className="text-xs font-medium text-foreground hover:text-foreground/80 flex items-center gap-1.5 transition-colors"
        >
          <Plus size={14} />
          <span>{t('inventory.addModifierGroup')}</span>
        </button>
      </div>

      {modifierGroups.length === 0 ? (
        <div className="rounded-card border border-dashed border-border/80 p-4 text-center">
          <p className="text-xs text-muted-foreground">{t('inventory.noModifiersHint')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {modifierGroups.map((group, groupIdx) => (
            <div
              key={group.id}
              className="rounded-card border border-border bg-secondary/30 p-3.5 space-y-3"
            >
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground font-semibold">#{groupIdx + 1}</span>
                <input
                  type="text"
                  placeholder={t('inventory.modifierGroupNamePlaceholder')}
                  value={group.name}
                  onChange={(e) => updateGroup(group.id, { name: e.target.value })}
                  className="field min-w-0 flex-1"
                />
                <button
                  type="button"
                  onClick={() => removeGroup(group.id)}
                  aria-label={t('inventory.removeGroup')}
                  className="icon-btn hover:text-bad hover:bg-bad/10"
                >
                  <Trash2 size={13} />
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <div className="flex items-center gap-1.5 bg-background border border-border rounded-control px-2 py-1">
                  <label className="label cursor-pointer flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={(group.minSelections ?? 0) > 0}
                      onChange={(e) =>
                        updateGroup(group.id, { minSelections: e.target.checked ? 1 : 0 })
                      }
                    />
                    <span>{t('inventory.required')}</span>
                  </label>
                </div>
                <div className="flex items-center gap-1.5 bg-background border border-border rounded-control px-2 py-1">
                  <label className="label cursor-pointer flex items-center gap-1">
                    <input
                      type="checkbox"
                      checked={(group.maxSelections ?? 1) > 1}
                      onChange={(e) =>
                        updateGroup(group.id, { maxSelections: e.target.checked ? 99 : 1 })
                      }
                    />
                    <span>{t('inventory.multiSelect')}</span>
                  </label>
                </div>
              </div>

              {/* Options list */}
              <div className="ps-3 space-y-2 border-s-2 border-border/80">
                {group.options.map((opt) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={t('inventory.optionNamePlaceholder')}
                      value={opt.name}
                      onChange={(e) => updateOption(group.id, opt.id, { name: e.target.value })}
                      className="field min-w-0 flex-1"
                    />
                    <div className="field w-32 shrink-0 flex items-center gap-1 py-0">
                      <span className="text-xs text-muted-foreground">+{settings.currency}</span>
                      <input
                        type="number"
                        step={moneyStep}
                        min="0"
                        aria-label={`${t('inventory.price')} — ${opt.name}`}
                        placeholder={fmtAmount(0)}
                        value={opt.priceDelta === 0 ? '' : opt.priceDelta}
                        onChange={(e) =>
                          updateOption(group.id, opt.id, {
                            priceDelta: parseFloat(e.target.value) || 0,
                          })
                        }
                        className="min-w-0 flex-1 bg-transparent focus:outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeOption(group.id, opt.id)}
                      aria-label={t('inventory.removeOption')}
                      className="icon-btn hover:text-bad"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => addOption(group.id)}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors pt-1"
                >
                  <Plus size={11} />
                  <span>{t('inventory.addOption')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
