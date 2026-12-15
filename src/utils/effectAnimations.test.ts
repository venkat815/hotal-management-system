import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BILL_ASSETS,
  createActionEffectBurst,
  detectActionEffectFromDepartment,
  GOLD_COIN_ASSET,
  KITCHEN_ASSETS,
} from './effectAnimations';

function createSeededRng(seed: number = 42): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('Department effect detector maps BILLING, CASHIER, and KITCHEN accurately without overlapping VEG/NON_VEG', () => {
  assert.equal(detectActionEffectFromDepartment('BILLING'), 'BILLING');
  assert.equal(detectActionEffectFromDepartment('Billing Desk'), 'BILLING');
  assert.equal(detectActionEffectFromDepartment('CASHIER'), 'CASHIER');
  assert.equal(detectActionEffectFromDepartment('KITCHEN'), 'KITCHEN');
  assert.equal(detectActionEffectFromDepartment('NON_VEG'), null);
  assert.equal(detectActionEffectFromDepartment('VEG'), null);
  assert.equal(detectActionEffectFromDepartment('MANAGER'), null);
  assert.equal(detectActionEffectFromDepartment('OTHER'), null);
});

test('BILLING burst generates flying currency bills with varied sizes and cleanup timing', () => {
  const burst = createActionEffectBurst(1, 'BILLING', undefined, createSeededRng(10));
  assert.equal(burst.type, 'BILLING');
  assert.ok(burst.bills && burst.bills.length >= 6);
  for (const bill of burst.bills) {
    assert.ok((BILL_ASSETS as readonly string[]).includes(bill.imageSrc));
    assert.ok(bill.peakY < -100, 'bills should float upward');
    assert.ok(bill.endY > 50, 'bills should fall downward');
  }
  assert.ok(burst.cleanupMs > 2000);
});

test('CASHIER burst generates explosive multi-direction cash notes', () => {
  const burst = createActionEffectBurst(2, 'CASHIER', undefined, createSeededRng(20));
  assert.equal(burst.type, 'CASHIER');
  assert.ok(burst.bills && burst.bills.length >= 12);
  const distinctX = new Set(burst.bills.map((b) => b.driftX));
  assert.ok(distinctX.size > 5, 'cashier burst should spread in diverse directions');
});

test('INCENTIVE burst generates golden coins and sparkles anchored to button origin', () => {
  const burst = createActionEffectBurst(
    3,
    'INCENTIVE',
    { x: 180, y: 420 },
    createSeededRng(30),
  );
  assert.equal(burst.type, 'INCENTIVE');
  assert.deepEqual(burst.origin, { x: 180, y: 420 });
  assert.ok(burst.coins && burst.coins.length >= 10);
  assert.ok(burst.sparkles && burst.sparkles.length >= 10);
  for (const coin of burst.coins) {
    assert.equal(coin.imageSrc, GOLD_COIN_ASSET);
    assert.ok(Math.abs(coin.spinYDeg) >= 720, 'coins should have 3D spin rotation');
    assert.ok(coin.dyEnd > 100, 'coins should fall downward');
  }
});

test('KITCHEN burst generates pan, spatula, pot, ingredients, rising smoke plumes, and sizzling particles', () => {
  const burst = createActionEffectBurst(4, 'KITCHEN', undefined, createSeededRng(40));
  assert.equal(burst.type, 'KITCHEN');
  assert.ok(burst.kitchenObjects);
  assert.deepEqual(
    burst.kitchenObjects.map((o) => o.id).sort(),
    ['ingredients', 'pan', 'pot', 'spatula'],
  );
  assert.equal(
    burst.kitchenObjects.find((o) => o.id === 'pan')?.imageSrc,
    KITCHEN_ASSETS.pan,
  );
  assert.ok(burst.smokePlumes && burst.smokePlumes.length >= 8);
  for (const plume of burst.smokePlumes) {
    assert.ok(plume.riseY < -100, 'smoke must rise upward');
  }
  assert.ok(burst.sizzles && burst.sizzles.length >= 8);
});
