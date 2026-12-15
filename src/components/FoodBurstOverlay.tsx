import React, { useEffect } from 'react';
import {
  FOOD_ANIMATION_DURATION_MS,
  FOOD_BURST_CLEANUP_MS,
  getFoodAnimationItems,
  type FoodAnimationCategory,
} from '../utils/shortcutsAndAnimations';

export interface FoodBurstEvent {
  burstId: number;
  category: FoodAnimationCategory;
}

interface FoodBurstOverlayProps {
  burst: FoodBurstEvent | null;
  onComplete: (burstId: number) => void;
}

/**
 * Non-blocking animated food celebration emerging from the bottom-right corner
 * whenever NON-VEG or VEG is selected.
 * - pointer-events-none guarantees buttons, tables, and modals are never blocked.
 * - Uses GPU-accelerated CSS keyframe animations (pop up, float & bounce, fall down & disappear).
 */
export const FoodBurstOverlay: React.FC<FoodBurstOverlayProps> = ({
  burst,
  onComplete,
}) => {
  useEffect(() => {
    if (!burst) return;
    const timer = window.setTimeout(() => {
      onComplete(burst.burstId);
    }, FOOD_BURST_CLEANUP_MS);
    return () => window.clearTimeout(timer);
  }, [burst, onComplete]);

  if (!burst) return null;

  const items = getFoodAnimationItems(burst.category);
  const isNonVeg = burst.category === 'NON_VEG';

  return (
    <div
      key={burst.burstId}
      aria-live="polite"
      aria-label={
        isNonVeg
          ? 'Non-Veg dishes animation: Chicken Biryani and Chicken Fried Leg Piece'
          : 'Veg dishes animation: South Indian Meals, Dosa, and Idly'
      }
      data-testid="food-burst-overlay"
      data-food-category={burst.category}
      className="fixed inset-0 z-40 pointer-events-none select-none no-print overflow-hidden flex items-end justify-end p-3 sm:p-6"
    >
      <div className="flex items-end justify-end gap-2.5 sm:gap-4 pr-1 pb-1">
        {items.map((item) => {
          const styleVars = {
            '--food-peak-y': `-${item.peakHeightPx}px`,
            '--food-sway-deg': `${item.swayDeg}deg`,
            animationDelay: `${item.delayMs}ms`,
            animationDuration: `${FOOD_ANIMATION_DURATION_MS}ms`,
          } as React.CSSProperties;

          return (
            <div
              key={`${burst.burstId}-${item.id}`}
              style={styleVars}
              className="food-pop-float-fall flex flex-col items-center will-change-transform"
            >
              <div
                className="relative w-24 h-24 sm:w-32 sm:h-32 rounded-2xl bg-white p-1.5 shadow-xl border-2 overflow-hidden"
                style={{ borderColor: item.accentColor }}
              >
                <img
                  src={item.imageSrc}
                  alt={item.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover rounded-xl"
                />
              </div>

              <div className="mt-1.5 bg-[#0B192C]/95 text-white px-2.5 py-1 rounded-lg shadow-lg border border-white/15 text-center max-w-[116px] sm:max-w-[144px]">
                <p className="font-display text-[11px] sm:text-xs font-bold leading-tight truncate">
                  {item.label}
                </p>
                <p className="text-[9px] sm:text-[10px] text-amber-200/90 leading-tight truncate">
                  {item.subtitle}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
