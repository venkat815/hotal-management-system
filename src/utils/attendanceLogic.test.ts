import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateAttendanceRecords,
  computeIncentiveTransition,
  formatCurrency,
  formatDisplayDate,
  generateEmployeeCode,
  getReportingYearBounds,
  getReportingYearForDate,
  validateBackupPayload,
  validateRegistrationInput,
} from './attendanceLogic';

test('November–October custom reporting year boundaries work accurately', () => {
  assert.equal(getReportingYearForDate('2026-11-01', 11), 2026);
  assert.equal(getReportingYearForDate('2026-12-14', 11), 2026);
  assert.equal(getReportingYearForDate('2027-01-01', 11), 2026);
  assert.equal(getReportingYearForDate('2027-10-31', 11), 2026);
  assert.equal(getReportingYearForDate('2027-11-01', 11), 2027);

  const bounds = getReportingYearBounds(2026, 11);
  assert.equal(bounds.startDate, '2026-11-01');
  assert.equal(bounds.endDate, '2027-10-31');
  assert.equal(bounds.shortLabel, '2026–2027');
  assert.equal(bounds.label, 'November 2026 – October 2027');
  assert.equal(bounds.months.length, 12);
  assert.equal(bounds.months[0].key, '2026-11');
  assert.equal(bounds.months[1].key, '2026-12');
  assert.equal(bounds.months[2].key, '2027-01');
  assert.equal(bounds.months[11].key, '2027-10');
});

test('₹10 daily incentive transitions add, preserve historical rates, remove, and never duplicate', () => {
  // New PRESENT earns ₹10
  const t1 = computeIncentiveTransition({
    previousStatus: null,
    newStatus: 'PRESENT',
    existingRateApplied: null,
    currentDailyRate: 10,
  });
  assert.deepEqual(t1, { action: 'INSERT', amount: 10, rateApplied: 10 });

  // Re-saving PRESENT when daily rate changed to ₹15 preserves original ₹10 rate and avoids duplicate
  const t2 = computeIncentiveTransition({
    previousStatus: 'PRESENT',
    newStatus: 'PRESENT',
    existingRateApplied: 10,
    currentDailyRate: 15,
  });
  assert.deepEqual(t2, { action: 'KEEP', amount: 10, rateApplied: 10 });

  // PRESENT -> LEAVE removes ₹10
  const t3 = computeIncentiveTransition({
    previousStatus: 'PRESENT',
    newStatus: 'LEAVE',
    existingRateApplied: 10,
    currentDailyRate: 10,
  });
  assert.deepEqual(t3, { action: 'DELETE', amount: 0, rateApplied: 0 });

  // PRESENT -> ABSENT removes ₹10
  const t4 = computeIncentiveTransition({
    previousStatus: 'PRESENT',
    newStatus: 'ABSENT',
    existingRateApplied: 10,
    currentDailyRate: 10,
  });
  assert.deepEqual(t4, { action: 'DELETE', amount: 0, rateApplied: 0 });

  // LEAVE -> PRESENT adds ₹10
  const t5 = computeIncentiveTransition({
    previousStatus: 'LEAVE',
    newStatus: 'PRESENT',
    existingRateApplied: null,
    currentDailyRate: 10,
  });
  assert.deepEqual(t5, { action: 'INSERT', amount: 10, rateApplied: 10 });

  // ABSENT -> LEAVE keeps ₹0
  const t6 = computeIncentiveTransition({
    previousStatus: 'ABSENT',
    newStatus: 'LEAVE',
    existingRateApplied: null,
    currentDailyRate: 10,
  });
  assert.deepEqual(t6, { action: 'NONE', amount: 0, rateApplied: 0 });
});

test('Attendance and incentive aggregation matches specification example', () => {
  const summary = aggregateAttendanceRecords([
    { attendanceDate: '2026-11-01', status: 'PRESENT', incentiveAmount: 10 },
    { attendanceDate: '2026-11-02', status: 'PRESENT', incentiveAmount: 10 },
    { attendanceDate: '2026-11-03', status: 'LEAVE', incentiveAmount: 0 },
    { attendanceDate: '2026-11-04', status: 'ABSENT', incentiveAmount: 0 },
    { attendanceDate: '2026-11-05', status: 'PRESENT', incentiveAmount: 10 },
  ]);
  assert.equal(summary.presentDays, 3);
  assert.equal(summary.leaveDays, 1);
  assert.equal(summary.absentDays, 1);
  assert.equal(summary.recordedDays, 5);
  assert.equal(summary.totalIncentive, 30);
});

test('Employee code generation produces unique department-prefixed sequential IDs', () => {
  assert.equal(generateEmployeeCode('NON_VEG', []), 'HT-NVG-001');
  assert.equal(
    generateEmployeeCode('NON_VEG', ['HT-NVG-001', 'HT-NVG-004']),
    'HT-NVG-005',
  );
  assert.equal(generateEmployeeCode('KITCHEN', ['HT-NVG-001']), 'HT-KIT-001');
});

test('Date and currency formatting work reliably', () => {
  assert.equal(formatDisplayDate('2026-12-14', 'DD-MM-YYYY'), '14-12-2026');
  assert.equal(formatDisplayDate('2026-12-14', 'DD MMM YYYY'), '14 Dec 2026');
  assert.equal(formatDisplayDate('2026-12-14', 'YYYY-MM-DD'), '2026-12-14');
  assert.equal(formatCurrency(250, '₹'), '₹250');
});

test('Backup payload validation rejects malformed JSON and accepts valid backup envelope', () => {
  assert.equal(validateBackupPayload(null).valid, false);
  assert.equal(validateBackupPayload({ version: '1.0', data: {} }).valid, false);
  assert.equal(
    validateBackupPayload({
      version: '1.0',
      data: {
        departments: [{ code: 'NON_VEG', name: 'NON VEG' }],
        employees: [
          {
            employeeCode: 'HT-NVG-001',
            name: 'Murugan K',
            joiningDate: '2026-01-10',
          },
        ],
        attendance: [
          {
            attendanceDate: '2026-11-01',
            status: 'PRESENT',
          },
        ],
        incentiveRecords: [],
      },
    }).valid,
    true,
  );
});

test('Registration validation enforces full name, email format, 8+ char password, and matching confirmation', () => {
  assert.equal(
    validateRegistrationInput({
      fullName: 'A',
      email: 'manager@hotelthavasi.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }).valid,
    false,
  );
  assert.equal(
    validateRegistrationInput({
      fullName: 'Pradeep Kumar',
      email: 'invalid-email',
      password: 'Password123',
      confirmPassword: 'Password123',
    }).valid,
    false,
  );
  assert.equal(
    validateRegistrationInput({
      fullName: 'Pradeep Kumar',
      email: 'manager@hotelthavasi.com',
      password: 'short',
      confirmPassword: 'short',
    }).valid,
    false,
  );
  assert.equal(
    validateRegistrationInput({
      fullName: 'Pradeep Kumar',
      email: 'manager@hotelthavasi.com',
      password: 'Password123',
      confirmPassword: 'Password999',
    }).valid,
    false,
  );
  assert.equal(
    validateRegistrationInput({
      fullName: 'Pradeep Kumar',
      email: 'manager@hotelthavasi.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    }).valid,
    true,
  );
});
