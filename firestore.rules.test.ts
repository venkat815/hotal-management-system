import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Static & structural security rule verifier covering the Dirty Dozen invariants
 * from security_spec.md against the Firestore security rules file and blueprint.
 */
const rulesPath = fs.existsSync(path.resolve('firestore.rules'))
  ? path.resolve('firestore.rules')
  : path.resolve('DRAFT_firestore.rules');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8'),
);

test('Dirty Dozen #1 & Global Safety Net: default-deny catch-all and rules_version 2 present', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('Dirty Dozen #2: Email verification strictly enforced for admin & operational writes', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isAdmin\(\)[\s\S]*isVerifiedUser\(\)/);
});

test('Dirty Dozen #3: Self-assigned admin escalation blocked on /users/{userId}', () => {
  assert.match(rulesText, /incoming\(\)\.role == 'manager' \|\| isAdmin\(\)/);
  assert.match(rulesText, /incoming\(\)\.role == existing\(\)\.role/);
});

test('Dirty Dozen #4 & #5: No blanket isSignedIn() reads; all allow list enforce ownerId or admin', () => {
  assert.doesNotMatch(rulesText, /allow (read|list|get):\s*if isSignedIn\(\);/);
  assert.match(rulesText, /match \/employees\/\{employeeDocId\}[\s\S]*allow list: if isVerifiedUser\(\) && resource\.data\.ownerId == request\.auth\.uid;/);
  assert.match(rulesText, /match \/attendance\/\{attendanceDocId\}[\s\S]*allow list: if isVerifiedUser\(\) && resource\.data\.ownerId == request\.auth\.uid;/);
  assert.match(rulesText, /match \/incentives\/\{incentiveDocId\}[\s\S]*allow list: if isVerifiedUser\(\) && resource\.data\.ownerId == request\.auth\.uid;/);
});

test('Dirty Dozen #6 & #7: Every blueprint collection has match block, isValidId, and strict keys().hasOnly', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.equal(paths.length, 7);
  for (const colPath of paths) {
    const colName = colPath.split('/')[1];
    assert.match(
      rulesText,
      new RegExp(`match /${colName}/\\{`),
      `Missing security rule match block for /${colName}`,
    );
  }
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
});

test('Dirty Dozen #8 & #9: Owner immutability and server request.time enforcement', () => {
  assert.match(rulesText, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
});

test('Dirty Dozen #10, #11 & #12: Relational existsAfter checks and PRESENT-only incentive guard', () => {
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/departments\//);
  assert.match(rulesText, /existsAfter\(\/databases\/\$\(database\)\/documents\/employees\//);
  assert.match(rulesText, /getAfter\(\/databases\/\$\(database\)\/documents\/attendance\/\$\(incoming\(\)\.attendanceDocId\)\)\.data\.status == 'PRESENT'/);
  assert.match(rulesText, /data\.status != 'PRESENT' && data\.incentiveAmount == 0/);
});
