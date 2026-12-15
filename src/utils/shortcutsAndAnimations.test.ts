import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectFoodCategoryFromDepartment,
  getFoodAnimationItems,
  isEditableTextTarget,
  resolveGlobalShortcutAction,
} from './shortcutsAndAnimations';

test('NON-VEG and VEG department detection returns exact food categories without false matches', () => {
  assert.equal(detectFoodCategoryFromDepartment('NON_VEG'), 'NON_VEG');
  assert.equal(detectFoodCategoryFromDepartment('NON VEG'), 'NON_VEG');
  assert.equal(detectFoodCategoryFromDepartment('Non-Veg Dining'), 'NON_VEG');
  assert.equal(detectFoodCategoryFromDepartment('VEG'), 'VEG');
  assert.equal(detectFoodCategoryFromDepartment('Veg Section'), 'VEG');
  assert.equal(detectFoodCategoryFromDepartment('KITCHEN'), null);
  assert.equal(detectFoodCategoryFromDepartment('CASHIER'), null);
  assert.equal(detectFoodCategoryFromDepartment('MANAGER'), null);
  assert.equal(detectFoodCategoryFromDepartment('BILLING'), null);
  assert.equal(detectFoodCategoryFromDepartment('OTHER'), null);
  assert.equal(detectFoodCategoryFromDepartment(''), null);
});

test('Food animation items match exact required NON-VEG and VEG dishes', () => {
  const nonVeg = getFoodAnimationItems('NON_VEG');
  assert.deepEqual(
    nonVeg.map((item) => item.label),
    ['Chicken Biryani', 'Chicken Fried Leg Piece'],
  );

  const veg = getFoodAnimationItems('VEG');
  assert.deepEqual(
    veg.map((item) => item.label),
    ['South Indian Meals', 'Dosa', 'Idly'],
  );
});

test('Editable target detection distinguishes text inputs/textareas from buttons and checkboxes', () => {
  assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'search' }), true);
  assert.equal(isEditableTextTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableTextTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableTextTarget({ tagName: 'INPUT', type: 'checkbox' }), false);
  assert.equal(isEditableTextTarget({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableTextTarget({ tagName: 'BODY' }), false);
  assert.equal(isEditableTextTarget(null), false);
});

test('Ctrl+A opens Add Employee outside text inputs and does not hijack typing inside inputs', () => {
  assert.equal(
    resolveGlobalShortcutAction(
      { key: 'a', ctrlKey: true, metaKey: false, altKey: false, target: { tagName: 'BODY' } },
      { isAuthenticated: true },
    ),
    'OPEN_ADD_EMPLOYEE',
  );

  assert.equal(
    resolveGlobalShortcutAction(
      { key: 'A', ctrlKey: true, metaKey: false, altKey: false, target: { tagName: 'BUTTON' } },
      { isAuthenticated: true },
    ),
    'OPEN_ADD_EMPLOYEE',
  );

  // Inside text inputs / textareas: do not hijack native Select All
  assert.equal(
    resolveGlobalShortcutAction(
      {
        key: 'a',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        target: { tagName: 'INPUT', type: 'text' },
      },
      { isAuthenticated: true },
    ),
    'NONE',
  );

  assert.equal(
    resolveGlobalShortcutAction(
      {
        key: 'a',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        target: { tagName: 'TEXTAREA' },
      },
      { isAuthenticated: true },
    ),
    'NONE',
  );

  // Unauthenticated users should not open Add Employee modal
  assert.equal(
    resolveGlobalShortcutAction(
      { key: 'a', ctrlKey: true, metaKey: false, altKey: false, target: { tagName: 'BODY' } },
      { isAuthenticated: false },
    ),
    'NONE',
  );
});

test('Ctrl+S always resolves to SAVE_ALL inside authenticated app even while editing inputs', () => {
  assert.equal(
    resolveGlobalShortcutAction(
      { key: 's', ctrlKey: true, metaKey: false, altKey: false, target: { tagName: 'BODY' } },
      { isAuthenticated: true },
    ),
    'SAVE_ALL',
  );

  assert.equal(
    resolveGlobalShortcutAction(
      {
        key: 's',
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        target: { tagName: 'INPUT', type: 'text' },
      },
      { isAuthenticated: true },
    ),
    'SAVE_ALL',
  );

  assert.equal(
    resolveGlobalShortcutAction(
      {
        key: 's',
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        target: { tagName: 'TEXTAREA' },
      },
      { isAuthenticated: true },
    ),
    'SAVE_ALL',
  );

  // Alt+Ctrl+S should not trigger accidentally
  assert.equal(
    resolveGlobalShortcutAction(
      { key: 's', ctrlKey: true, metaKey: false, altKey: true, target: { tagName: 'BODY' } },
      { isAuthenticated: true },
    ),
    'NONE',
  );
});
