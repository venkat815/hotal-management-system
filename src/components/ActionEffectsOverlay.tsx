import React, { useEffect } from 'react';
import type { ActionEffectBurst } from '../utils/effectAnimations';

interface ActionEffectsOverlayProps {
  bursts: ActionEffectBurst[];
  onComplete: (burstId: number) => void;
}

const BurstItem: React.FC<{
  burst: ActionEffectBurst;
  onComplete: (burstId: number) => void;
}> = ({ burst, onComplete }) => {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      onComplete(burst.burstId);
    }, burst.cleanupMs);
    return () => window.clearTimeout(timer);
  }, [burst.burstId, burst.cleanupMs, onComplete]);

  if ((burst.type === 'BILLING' || burst.type === 'CASHIER') && burst.bills) {
    return (
      <div
        data-testid={`effect-burst-${burst.type.toLowerCase()}`}
        className="fixed inset-0 pointer-events-none select-none overflow-hidden"
        style={{ perspective: '900px' }}
      >
        {burst.bills.map((bill) => {
          const vars = {
            '--bill-drift-x': `${bill.driftX}px`,
            '--bill-peak-y': `${bill.peakY}px`,
            '--bill-end-x': `${bill.endX}px`,
            '--bill-end-y': `${bill.endY}px`,
            '--bill-rot-start': `${bill.rotStart}deg`,
            '--bill-rot-mid': `${bill.rotMid}deg`,
            '--bill-rot-end': `${bill.rotEnd}deg`,
            '--bill-flip-x': `${bill.flipX}deg`,
            right: `${bill.startRightPx}px`,
            bottom: '-24px',
            width: `${bill.widthPx}px`,
            animationDelay: `${bill.delayMs}ms`,
            animationDuration: `${bill.durationMs}ms`,
          } as React.CSSProperties;

          return (
            <img
              key={bill.id}
              src={bill.imageSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={vars}
              className="absolute h-auto object-contain pointer-events-none select-none will-change-transform effect-currency-bill"
            />
          );
        })}
      </div>
    );
  }

  if (burst.type === 'INCENTIVE' && burst.coins) {
    const originX =
      burst.origin?.x ??
      (typeof window !== 'undefined' ? Math.round(window.innerWidth * 0.5) : 320);
    const originY =
      burst.origin?.y ??
      (typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.5) : 320);

    return (
      <div
        data-testid="effect-burst-incentive"
        className="fixed inset-0 pointer-events-none select-none overflow-hidden"
        style={{ perspective: '900px' }}
      >
        {/* Subtle golden 4-point sparkle stars around the Incentive button */}
        {(burst.sparkles || []).map((sp) => {
          const spVars = {
            '--sparkle-dx': `${sp.dx}px`,
            '--sparkle-dy': `${sp.dy}px`,
            left: `${originX}px`,
            top: `${originY}px`,
            width: `${sp.sizePx}px`,
            height: `${sp.sizePx}px`,
            animationDelay: `${sp.delayMs}ms`,
            animationDuration: `${sp.durationMs}ms`,
          } as React.CSSProperties;

          return (
            <svg
              key={sp.id}
              viewBox="0 0 24 24"
              aria-hidden="true"
              style={spVars}
              className="absolute pointer-events-none select-none will-change-transform effect-gold-sparkle"
            >
              <path
                d="M12 0 L14.4 9.6 L24 12 L14.4 14.4 L12 24 L9.6 14.4 L0 12 L9.6 9.6 Z"
                fill="#F5C542"
              />
            </svg>
          );
        })}

        {/* Realistic metallic golden coins bursting in 3D spin directly over interface */}
        {burst.coins.map((coin) => {
          const coinVars = {
            '--coin-dx-mid': `${coin.dxMid}px`,
            '--coin-dy-mid': `${coin.dyMid}px`,
            '--coin-dx-end': `${coin.dxEnd}px`,
            '--coin-dy-end': `${coin.dyEnd}px`,
            '--coin-spin-y': `${coin.spinYDeg}deg`,
            '--coin-tilt-z': `${coin.tiltZDeg}deg`,
            left: `${originX - Math.round(coin.sizePx / 2)}px`,
            top: `${originY - Math.round(coin.sizePx / 2)}px`,
            width: `${coin.sizePx}px`,
            height: `${coin.sizePx}px`,
            animationDelay: `${coin.delayMs}ms`,
            animationDuration: `${coin.durationMs}ms`,
          } as React.CSSProperties;

          return (
            <img
              key={coin.id}
              src={coin.imageSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={coinVars}
              className="absolute object-contain pointer-events-none select-none will-change-transform effect-gold-coin"
            />
          );
        })}
      </div>
    );
  }

  if (burst.type === 'KITCHEN' && burst.kitchenObjects) {
    return (
      <div
        data-testid="effect-burst-kitchen"
        className="fixed inset-0 pointer-events-none select-none overflow-hidden"
      >
        {/* Natural soft wispy white/grey cooking steam & smoke rising from pan & pot */}
        {(burst.smokePlumes || []).map((plume, idx) => {
          const smokeVars = {
            '--smoke-drift-x': `${plume.driftX}px`,
            '--smoke-rise-y': `${plume.riseY}px`,
            right: `${plume.rightOffsetPx}px`,
            bottom: `${plume.bottomOffsetPx}px`,
            width: `${plume.widthPx}px`,
            height: `${Math.round(plume.widthPx * 1.35)}px`,
            animationDelay: `${plume.delayMs}ms`,
            animationDuration: `${plume.durationMs}ms`,
          } as React.CSSProperties;

          return (
            <svg
              key={plume.id}
              viewBox="0 0 120 160"
              aria-hidden="true"
              style={smokeVars}
              className="absolute pointer-events-none select-none will-change-transform effect-kitchen-smoke"
            >
              <defs>
                <filter id={`smoke-blur-${burst.burstId}-${idx}`} x="-35%" y="-35%" width="170%" height="170%">
                  <feGaussianBlur stdDeviation="8" />
                </filter>
                <linearGradient id={`smoke-grad-${burst.burstId}-${idx}`} x1="0" y1="1" x2="0" y2="0">
                  <stop offset="0%" stopColor="#CBD5E1" stopOpacity="0.58" />
                  <stop offset="55%" stopColor="#F1F5F9" stopOpacity="0.46" />
                  <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.06" />
                </linearGradient>
              </defs>
              <path
                d="M58 148 C34 128 24 102 42 78 C58 58 34 36 52 16 C68 6 88 22 80 46 C72 68 96 86 78 112 C68 128 74 142 58 148 Z"
                fill={`url(#smoke-grad-${burst.burstId}-${idx})`}
                filter={`url(#smoke-blur-${burst.burstId}-${idx})`}
              />
            </svg>
          );
        })}

        {/* Subtle warm sizzling sparks popping off the cooking pan */}
        {(burst.sizzles || []).map((sz) => {
          const szVars = {
            '--sizzle-dx': `${sz.dx}px`,
            '--sizzle-dy': `${sz.dy}px`,
            right: `${sz.rightOffsetPx}px`,
            bottom: `${sz.bottomOffsetPx}px`,
            width: `${sz.sizePx}px`,
            height: `${sz.sizePx}px`,
            animationDelay: `${sz.delayMs}ms`,
            animationDuration: `${sz.durationMs}ms`,
          } as React.CSSProperties;

          return (
            <svg
              key={sz.id}
              viewBox="0 0 16 16"
              aria-hidden="true"
              style={szVars}
              className="absolute pointer-events-none select-none will-change-transform effect-kitchen-sizzle"
            >
              <path
                d="M8 1 Q10 6 15 8 Q10 10 8 15 Q6 10 1 8 Q6 6 8 1 Z"
                fill="#F97316"
                fillOpacity="0.88"
              />
            </svg>
          );
        })}

        {/* Realistic transparent-background cooking objects directly over interface (no boxes, no borders, no labels) */}
        {burst.kitchenObjects.map((obj) => {
          const objVars = {
            right: `${obj.rightOffsetPx}px`,
            bottom: '-30px',
            width: `${obj.widthPx}px`,
            animationDelay: `${obj.delayMs}ms`,
            animationDuration: `${obj.durationMs}ms`,
          } as React.CSSProperties;

          return (
            <img
              key={`${burst.burstId}-${obj.id}`}
              src={obj.imageSrc}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              style={objVars}
              className={`absolute h-auto object-contain pointer-events-none select-none will-change-transform max-w-[34vw] sm:max-w-none ${obj.motionClass}`}
            />
          );
        })}
      </div>
    );
  }

  return null;
};

/**
 * Renders all active realistic transparent-object animations directly over the app UI.
 * Zero containers, zero frames, zero text labels, pointer-events-none, automatic cleanup.
 */
export const ActionEffectsOverlay: React.FC<ActionEffectsOverlayProps> = ({
  bursts,
  onComplete,
}) => {
  if (bursts.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-50 pointer-events-none select-none no-print overflow-hidden"
    >
      {bursts.map((burst) => (
        <BurstItem key={burst.burstId} burst={burst} onComplete={onComplete} />
      ))}
    </div>
  );
};
