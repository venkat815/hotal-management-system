export type FoodAnimationCategory = 'NON_VEG' | 'VEG';

export interface FoodAnimationItem {
  id: string;
  label: string;
  subtitle: string;
  imageSrc: string;
  accentColor: string;
  delayMs: number;
  peakHeightPx: number;
  swayDeg: number;
}

export const NON_VEG_FOOD_ITEMS: FoodAnimationItem[] = [
  {
    id: 'chicken-biryani',
    label: 'Chicken Biryani',
    subtitle: 'NON-VEG Special',
    imageSrc: '/images/food/chicken-biryani.jpg',
    accentColor: '#B91C1C',
    delayMs: 0,
    peakHeightPx: 148,
    swayDeg: -5,
  },
  {
    id: 'chicken-fried-leg',
    label: 'Chicken Fried Leg Piece',
    subtitle: 'Crispy Signature',
    imageSrc: '/images/food/chicken-fried-leg.jpg',
    accentColor: '#C2410C',
    delayMs: 170,
    peakHeightPx: 122,
    swayDeg: 5,
  },
];

export const VEG_FOOD_ITEMS: FoodAnimationItem[] = [
  {
    id: 'south-indian-meals',
    label: 'South Indian Meals',
    subtitle: 'Banana Leaf Feast',
    imageSrc: '/images/food/south-indian-meals.jpg',
    accentColor: '#15803D',
    delayMs: 0,
    peakHeightPx: 156,
    swayDeg: -4,
  },
  {
    id: 'dosa',
    label: 'Dosa',
    subtitle: 'Golden Crispy Roast',
    imageSrc: '/images/food/dosa.jpg',
    accentColor: '#CA8A04',
    delayMs: 140,
    peakHeightPx: 132,
    swayDeg: 4,
  },
  {
    id: 'idly',
    label: 'Idly',
    subtitle: 'Soft Steamed Trio',
    imageSrc: '/images/food/idly.jpg',
    accentColor: '#047857',
    delayMs: 280,
    peakHeightPx: 112,
    swayDeg: -3,
  },
];

export const FOOD_ANIMATION_DURATION_MS = 2850;
export const FOOD_BURST_CLEANUP_MS = 3350;

export function getFoodAnimationItems(
  category: FoodAnimationCategory,
): FoodAnimationItem[] {
  return category === 'NON_VEG' ? NON_VEG_FOOD_ITEMS : VEG_FOOD_ITEMS;
}

/**
 * Detects whether a department code or display name corresponds to NON-VEG or VEG.
 * Checked strictly in NON-VEG-first order so "NON VEG" never matches "VEG".
 */
export function detectFoodCategoryFromDepartment(
  codeOrName?: string | null,
): FoodAnimationCategory | null {
  if (!codeOrName) return null;
  const normalized = codeOrName.trim().toUpperCase().replace(/[\s_-]+/g, ' ');
  if (!normalized) return null;

  if (
    normalized === 'NON VEG' ||
    normalized === 'NONVEG' ||
    normalized.includes('NON VEG') ||
    normalized.includes('NONVEG')
  ) {
    return 'NON_VEG';
  }

  if (
    normalized === 'VEG' ||
    normalized === 'VEGETARIAN' ||
    /\bVEG\b/.test(normalized)
  ) {
    return 'VEG';
  }

  return null;
}

export interface ShortcutTargetLike {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'submit',
  'reset',
  'checkbox',
  'radio',
  'range',
  'color',
  'file',
  'image',
]);

/**
 * Returns true when the keyboard event target is a text-entry control
 * where typing / native Select All (Ctrl+A) must remain undisturbed.
 */
export function isEditableTextTarget(
  target: ShortcutTargetLike | EventTarget | null | undefined,
): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as ShortcutTargetLike;
  if (el.isContentEditable) return true;
  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const inputType = (el.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }
  if (typeof el.closest === 'function') {
    try {
      if (el.closest('[contenteditable="true"]')) return true;
    } catch {
      // Ignore selector errors
    }
  }
  return false;
}

export interface ShortcutKeyEventLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  target?: ShortcutTargetLike | EventTarget | null;
}

export type GlobalShortcutAction = 'OPEN_ADD_EMPLOYEE' | 'SAVE_ALL' | 'NONE';

/**
 * Resolves global keyboard shortcuts:
 * - Ctrl+A (or Cmd+A): opens Add Employee modal anywhere outside active text inputs/textareas.
 * - Ctrl+S (or Cmd+S): always saves active/modified application data (even inside forms/inputs)
 *   and prevents the browser's default Save Page dialog.
 */
export function resolveGlobalShortcutAction(
  event: ShortcutKeyEventLike,
  options: { isAuthenticated: boolean },
): GlobalShortcutAction {
  if (!options.isAuthenticated) return 'NONE';
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return 'NONE';

  const key = (event.key || '').toLowerCase();

  if (key === 's' && !event.shiftKey) {
    return 'SAVE_ALL';
  }

  if (key === 'a' && !event.shiftKey) {
    if (isEditableTextTarget(event.target)) {
      return 'NONE';
    }
    return 'OPEN_ADD_EMPLOYEE';
  }

  return 'NONE';
}
