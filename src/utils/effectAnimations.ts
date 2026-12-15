export type ActionEffectType = 'BILLING' | 'CASHIER' | 'INCENTIVE' | 'KITCHEN';

export interface EffectOrigin {
  x: number;
  y: number;
}

export interface CurrencyBillParticle {
  id: string;
  imageSrc: string;
  widthPx: number;
  startRightPx: number;
  driftX: number;
  peakY: number;
  endX: number;
  endY: number;
  rotStart: number;
  rotMid: number;
  rotEnd: number;
  flipX: number;
  delayMs: number;
  durationMs: number;
}

export interface CoinParticle {
  id: string;
  imageSrc: string;
  sizePx: number;
  dxMid: number;
  dyMid: number;
  dxEnd: number;
  dyEnd: number;
  spinYDeg: number;
  tiltZDeg: number;
  delayMs: number;
  durationMs: number;
}

export interface SparkleParticle {
  id: string;
  dx: number;
  dy: number;
  sizePx: number;
  delayMs: number;
  durationMs: number;
}

export interface KitchenObjectParticle {
  id: 'pan' | 'spatula' | 'pot' | 'ingredients';
  imageSrc: string;
  alt: string;
  motionClass: string;
  rightOffsetPx: number;
  widthPx: number;
  delayMs: number;
  durationMs: number;
}

export interface SmokePlumeParticle {
  id: string;
  rightOffsetPx: number;
  bottomOffsetPx: number;
  widthPx: number;
  driftX: number;
  riseY: number;
  delayMs: number;
  durationMs: number;
}

export interface SizzleParticle {
  id: string;
  rightOffsetPx: number;
  bottomOffsetPx: number;
  dx: number;
  dy: number;
  sizePx: number;
  delayMs: number;
  durationMs: number;
}

export interface ActionEffectBurst {
  burstId: number;
  type: ActionEffectType;
  origin?: EffectOrigin;
  bills?: CurrencyBillParticle[];
  coins?: CoinParticle[];
  sparkles?: SparkleParticle[];
  kitchenObjects?: KitchenObjectParticle[];
  smokePlumes?: SmokePlumeParticle[];
  sizzles?: SizzleParticle[];
  cleanupMs: number;
}

export const BILL_ASSETS = [
  '/images/effects/bill-green.svg',
  '/images/effects/bill-gold.svg',
  '/images/effects/bill-violet.svg',
] as const;

export const GOLD_COIN_ASSET = '/images/effects/gold-coin.png';

export const KITCHEN_ASSETS = {
  pan: '/images/effects/cooking-pan.png',
  spatula: '/images/effects/chef-spatula.png',
  pot: '/images/effects/cooking-pot.png',
  ingredients: '/images/effects/food-ingredients.png',
} as const;

/**
 * Detects whether a department code or display name should trigger
 * the BILLING, CASHIER, or KITCHEN realistic animation.
 */
export function detectActionEffectFromDepartment(
  codeOrName?: string | null,
): ActionEffectType | null {
  if (!codeOrName) return null;
  const normalized = codeOrName.trim().toUpperCase().replace(/[\s_-]+/g, ' ');
  if (!normalized) return null;

  if (normalized === 'BILLING' || normalized.includes('BILLING')) {
    return 'BILLING';
  }
  if (normalized === 'CASHIER' || normalized.includes('CASHIER')) {
    return 'CASHIER';
  }
  if (normalized === 'KITCHEN' || normalized.includes('KITCHEN')) {
    return 'KITCHEN';
  }
  return null;
}

function randBetween(min: number, max: number, rng: () => number): number {
  return min + (max - min) * rng();
}

export function createActionEffectBurst(
  burstId: number,
  type: ActionEffectType,
  origin?: EffectOrigin,
  rng: () => number = Math.random,
): ActionEffectBurst {
  if (type === 'BILLING') {
    const count = 9;
    const bills: CurrencyBillParticle[] = Array.from({ length: count }, (_, idx) => {
      const driftX = -Math.round(randBetween(35, 250, rng));
      const peakY = -Math.round(randBetween(170, 320, rng));
      return {
        id: `bill-${burstId}-${idx}`,
        imageSrc: BILL_ASSETS[idx % BILL_ASSETS.length],
        widthPx: Math.round(randBetween(74, 108, rng)),
        startRightPx: Math.round(randBetween(14, 118, rng)),
        driftX,
        peakY,
        endX: driftX + Math.round(randBetween(-55, 30, rng)),
        endY: Math.round(randBetween(110, 175, rng)),
        rotStart: Math.round(randBetween(-28, 22, rng)),
        rotMid: Math.round(randBetween(-48, 42, rng)),
        rotEnd: Math.round(randBetween(-95, 95, rng)),
        flipX: Math.round(randBetween(12, 42, rng)),
        delayMs: Math.round(idx * 85 + randBetween(0, 60, rng)),
        durationMs: Math.round(randBetween(2050, 2650, rng)),
      };
    });

    return {
      burstId,
      type,
      bills,
      cleanupMs: 3400,
    };
  }

  if (type === 'CASHIER') {
    const count = 16;
    const bills: CurrencyBillParticle[] = Array.from({ length: count }, (_, idx) => {
      const spreadAngle = randBetween(102, 168, rng) * (Math.PI / 180);
      const speed = randBetween(220, 440, rng);
      const driftX = Math.round(Math.cos(spreadAngle) * speed);
      const peakY = -Math.round(Math.sin(spreadAngle) * speed);
      return {
        id: `cash-${burstId}-${idx}`,
        imageSrc: BILL_ASSETS[idx % BILL_ASSETS.length],
        widthPx: Math.round(randBetween(68, 114, rng)),
        startRightPx: Math.round(randBetween(12, 76, rng)),
        driftX,
        peakY,
        endX: driftX + Math.round(randBetween(-95, 45, rng)),
        endY: Math.round(randBetween(120, 210, rng)),
        rotStart: Math.round(randBetween(-35, 35, rng)),
        rotMid: Math.round(randBetween(-145, 145, rng)),
        rotEnd: Math.round(randBetween(-280, 280, rng)),
        flipX: Math.round(randBetween(25, 65, rng)),
        delayMs: Math.round(randBetween(0, 220, rng)),
        durationMs: Math.round(randBetween(1850, 2550, rng)),
      };
    });

    return {
      burstId,
      type,
      bills,
      cleanupMs: 3100,
    };
  }

  if (type === 'INCENTIVE') {
    const coinCount = 14;
    const coins: CoinParticle[] = Array.from({ length: coinCount }, (_, idx) => {
      const angle =
        ((idx / coinCount) * Math.PI * 1.65 - Math.PI * 0.82) +
        randBetween(-0.18, 0.18, rng);
      const radius = randBetween(72, 175, rng);
      const dxMid = Math.round(Math.sin(angle) * radius);
      const dyMid = -Math.round(Math.abs(Math.cos(angle)) * radius * 0.92 + 35);
      return {
        id: `coin-${burstId}-${idx}`,
        imageSrc: GOLD_COIN_ASSET,
        sizePx: Math.round(randBetween(30, 46, rng)),
        dxMid,
        dyMid,
        dxEnd: dxMid + Math.round(dxMid * 0.35 + randBetween(-20, 20, rng)),
        dyEnd: Math.round(randBetween(135, 240, rng)),
        spinYDeg: Math.round(randBetween(720, 1260, rng)) * (idx % 2 === 0 ? 1 : -1),
        tiltZDeg: Math.round(randBetween(-36, 36, rng)),
        delayMs: Math.round(randBetween(0, 180, rng)),
        durationMs: Math.round(randBetween(1550, 2150, rng)),
      };
    });

    const sparkleCount = 16;
    const sparkles: SparkleParticle[] = Array.from(
      { length: sparkleCount },
      (_, idx) => {
        const angle = (idx / sparkleCount) * Math.PI * 2 + randBetween(-0.2, 0.2, rng);
        const dist = randBetween(38, 125, rng);
        return {
          id: `sparkle-${burstId}-${idx}`,
          dx: Math.round(Math.cos(angle) * dist),
          dy: Math.round(Math.sin(angle) * dist - 14),
          sizePx: Math.round(randBetween(10, 18, rng)),
          delayMs: Math.round(randBetween(0, 260, rng)),
          durationMs: Math.round(randBetween(750, 1250, rng)),
        };
      },
    );

    return {
      burstId,
      type,
      origin,
      coins,
      sparkles,
      cleanupMs: 2550,
    };
  }

  // KITCHEN: Cooking pan, chef's spatula, cooking pot, food ingredients + rising steam + sizzle
  const kitchenObjects: KitchenObjectParticle[] = [
    {
      id: 'pot',
      imageSrc: KITCHEN_ASSETS.pot,
      alt: 'Cooking pot',
      motionClass: 'kitchen-pot-motion',
      rightOffsetPx: 148,
      widthPx: 118,
      delayMs: 40,
      durationMs: 2850,
    },
    {
      id: 'pan',
      imageSrc: KITCHEN_ASSETS.pan,
      alt: 'Cooking pan',
      motionClass: 'kitchen-pan-motion',
      rightOffsetPx: 18,
      widthPx: 152,
      delayMs: 0,
      durationMs: 2900,
    },
    {
      id: 'ingredients',
      imageSrc: KITCHEN_ASSETS.ingredients,
      alt: 'Food ingredients',
      motionClass: 'kitchen-ingredients-motion',
      rightOffsetPx: 88,
      widthPx: 112,
      delayMs: 140,
      durationMs: 2700,
    },
    {
      id: 'spatula',
      imageSrc: KITCHEN_ASSETS.spatula,
      alt: 'Chef spatula',
      motionClass: 'kitchen-spatula-motion',
      rightOffsetPx: 12,
      widthPx: 92,
      delayMs: 110,
      durationMs: 2800,
    },
  ];

  const smokePlumes: SmokePlumeParticle[] = Array.from({ length: 10 }, (_, idx) => ({
    id: `smoke-${burstId}-${idx}`,
    rightOffsetPx: Math.round(
      idx % 2 === 0
        ? randBetween(56, 128, rng)
        : randBetween(162, 232, rng),
    ),
    bottomOffsetPx: Math.round(randBetween(148, 198, rng)),
    widthPx: Math.round(randBetween(66, 114, rng)),
    driftX: Math.round(randBetween(-48, 36, rng)),
    riseY: -Math.round(randBetween(155, 260, rng)),
    delayMs: Math.round(240 + idx * 165),
    durationMs: Math.round(randBetween(1700, 2250, rng)),
  }));

  const sizzles: SizzleParticle[] = Array.from({ length: 12 }, (_, idx) => ({
    id: `sizzle-${burstId}-${idx}`,
    rightOffsetPx: Math.round(randBetween(52, 210, rng)),
    bottomOffsetPx: Math.round(randBetween(138, 185, rng)),
    dx: Math.round(randBetween(-36, 36, rng)),
    dy: -Math.round(randBetween(28, 72, rng)),
    sizePx: Math.round(randBetween(5, 9, rng)),
    delayMs: Math.round(280 + idx * 125 + randBetween(0, 60, rng)),
    durationMs: Math.round(randBetween(620, 960, rng)),
  }));

  return {
    burstId,
    type,
    kitchenObjects,
    smokePlumes,
    sizzles,
    cleanupMs: 3650,
  };
}
