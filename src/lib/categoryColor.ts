import type { Category } from '../types';

/** The colours a category can have, in the order they are given out. Their values are `--category-*` in index.css. */
export const CATEGORY_HUES = ['blue', 'amber', 'emerald', 'purple', 'rose', 'slate'] as const;
export type CategoryHue = (typeof CATEGORY_HUES)[number];

/** What is saved with a category of this colour. */
export const categoryColor = (hue: CategoryHue): string => `badge badge-${hue}`;

/**
 * The colour saved with a category, whatever wrote it: this app's class name, or the Tailwind one that older
 * versions and imported catalogues carry. Slate, the quietest, for anything else.
 */
export function categoryHue(color: string | undefined): CategoryHue {
  return CATEGORY_HUES.find((hue) => color?.includes(hue)) ?? 'slate';
}

/** The class that gives an element a category's colour, as `--tone`. */
export const categoryTone = (color: string | undefined): string => `badge-${categoryHue(color)}`;

/** The colour the fewest categories have, so that a new one looks different from those already there. */
export function leastUsedHue(categories: Pick<Category, 'color'>[]): CategoryHue {
  const uses = (hue: CategoryHue) =>
    categories.filter((category) => categoryHue(category.color) === hue).length;
  return [...CATEGORY_HUES].sort((a, b) => uses(a) - uses(b))[0];
}
