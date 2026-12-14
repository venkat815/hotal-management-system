export type AttendanceStatus = 'PRESENT' | 'LEAVE' | 'ABSENT';
export type EmployeeStatus = 'ACTIVE' | 'INACTIVE';
export type DateFormatOption = 'DD-MM-YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';

export interface DefaultDepartmentSeed {
  code: string;
  name: string;
  prefix: string;
  displayOrder: number;
}

export const DEFAULT_DEPARTMENTS: DefaultDepartmentSeed[] = [
  { code: 'NON_VEG', name: 'NON VEG', prefix: 'NVG', displayOrder: 1 },
  { code: 'VEG', name: 'VEG', prefix: 'VEG', displayOrder: 2 },
  { code: 'KITCHEN', name: 'KITCHEN', prefix: 'KIT', displayOrder: 3 },
  { code: 'CASHIER', name: 'CASHIER', prefix: 'CSH', displayOrder: 4 },
  { code: 'MANAGER', name: 'MANAGER', prefix: 'MGR', displayOrder: 5 },
  { code: 'BILLING', name: 'BILLING', prefix: 'BIL', displayOrder: 6 },
  { code: 'OTHER', name: 'OTHER', prefix: 'OTH', displayOrder: 7 },
];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function getTodayIsoDate(referenceDate: Date = new Date()): string {
  const y = referenceDate.getFullYear();
  const m = String(referenceDate.getMonth() + 1).padStart(2, '0');
  const d = String(referenceDate.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

export function getMonthDateRange(year: number, month1To12: number): {
  startDate: string;
  endDate: string;
} {
  const mm = String(month1To12).padStart(2, '0');
  const lastDay = String(getDaysInMonth(year, month1To12)).padStart(2, '0');
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${lastDay}`,
  };
}

/**
 * Custom Reporting Year (Default: November 1 to October 31).
 * For startMonth = 11:
 *  - 2026-11-01 .. 2027-10-31 => startYear 2026 ("2026–2027")
 *  - 2027-11-01 .. 2028-10-31 => startYear 2027 ("2027–2028")
 */
export function getReportingYearForDate(
  isoDate: string,
  startMonth: number = 11,
): number {
  const [y, m] = isoDate.split('-').map(Number);
  if (startMonth === 1) return y;
  return m >= startMonth ? y : y - 1;
}

export interface ReportingMonthSlot {
  year: number;
  month: number; // 1..12
  key: string; // YYYY-MM
  monthName: string;
  shortLabel: string; // e.g. "Nov 26"
  fullLabel: string; // e.g. "November 2026"
  startDate: string;
  endDate: string;
}

export interface ReportingYearBounds {
  startYear: number;
  endYear: number;
  startDate: string;
  endDate: string;
  shortLabel: string; // e.g. "2026–2027"
  label: string; // e.g. "November 2026 – October 2027"
  months: ReportingMonthSlot[];
}

export function getReportingYearBounds(
  startYear: number,
  startMonth: number = 11,
): ReportingYearBounds {
  const normalizedStartMonth = Math.min(12, Math.max(1, Math.floor(startMonth)));
  const months: ReportingMonthSlot[] = [];

  for (let i = 0; i < 12; i++) {
    const rawMonth = normalizedStartMonth - 1 + i; // 0-indexed offset
    const year = startYear + Math.floor(rawMonth / 12);
    const month = (rawMonth % 12) + 1;
    const mm = String(month).padStart(2, '0');
    const range = getMonthDateRange(year, month);
    const monthName = MONTH_NAMES[month - 1];
    const shortMonth = MONTH_SHORT_NAMES[month - 1];
    months.push({
      year,
      month,
      key: `${year}-${mm}`,
      monthName,
      shortLabel: `${shortMonth} ${String(year).slice(-2)}`,
      fullLabel: `${monthName} ${year}`,
      startDate: range.startDate,
      endDate: range.endDate,
    });
  }

  const first = months[0];
  const last = months[months.length - 1];
  const endYear = last.year;
  const shortLabel =
    startYear === endYear ? `${startYear}` : `${startYear}–${endYear}`;

  return {
    startYear,
    endYear,
    startDate: first.startDate,
    endDate: last.endDate,
    shortLabel,
    label: `${first.fullLabel} – ${last.fullLabel}`,
    months,
  };
}

export function getDepartmentPrefix(deptCode: string): string {
  const match = DEFAULT_DEPARTMENTS.find((d) => d.code === deptCode);
  if (match) return match.prefix;
  return (
    deptCode
      .replace(/[^A-Za-z]/g, '')
      .toUpperCase()
      .slice(0, 3) || 'EMP'
  );
}

export function generateEmployeeCode(
  deptCode: string,
  existingCodes: string[],
): string {
  const prefix = getDepartmentPrefix(deptCode);
  const pattern = new RegExp(`^HT-${prefix}-(\\d+)$`, 'i');
  let maxNum = 0;
  for (const code of existingCodes) {
    const m = code.match(pattern);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  const existingSet = new Set(existingCodes.map((c) => c.toUpperCase()));
  let candidateNum = maxNum + 1;
  let candidate = `HT-${prefix}-${String(candidateNum).padStart(3, '0')}`;
  while (existingSet.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `HT-${prefix}-${String(candidateNum).padStart(3, '0')}`;
  }
  return candidate;
}

export interface IncentiveTransitionResult {
  action: 'INSERT' | 'KEEP' | 'DELETE' | 'NONE';
  amount: number;
  rateApplied: number;
}

/**
 * Computes exact incentive ledger action for an attendance upsert.
 * Rules:
 * - PRESENT earns currentDailyRate (default ₹10).
 * - Re-saving PRESENT preserves the original rateApplied and never creates duplicates.
 * - PRESENT -> LEAVE or ABSENT removes that day's incentive record (₹0).
 * - LEAVE or ABSENT -> PRESENT inserts a single incentive record at currentDailyRate.
 */
export function computeIncentiveTransition(params: {
  previousStatus: AttendanceStatus | null;
  newStatus: AttendanceStatus;
  existingRateApplied: number | null;
  currentDailyRate: number;
}): IncentiveTransitionResult {
  const safeRate = Math.max(0, Math.floor(params.currentDailyRate));

  if (params.newStatus === 'PRESENT') {
    if (
      params.previousStatus === 'PRESENT' &&
      params.existingRateApplied !== null &&
      params.existingRateApplied !== undefined
    ) {
      return {
        action: 'KEEP',
        amount: params.existingRateApplied,
        rateApplied: params.existingRateApplied,
      };
    }
    return {
      action: 'INSERT',
      amount: safeRate,
      rateApplied: safeRate,
    };
  }

  // LEAVE or ABSENT => ₹0
  if (params.previousStatus === 'PRESENT' || params.existingRateApplied !== null) {
    return {
      action: 'DELETE',
      amount: 0,
      rateApplied: 0,
    };
  }

  return {
    action: 'NONE',
    amount: 0,
    rateApplied: 0,
  };
}

export interface AttendanceIncentiveRow {
  attendanceDate: string;
  status: AttendanceStatus;
  incentiveAmount: number;
}

export interface AggregatedAttendanceSummary {
  presentDays: number;
  leaveDays: number;
  absentDays: number;
  recordedDays: number;
  totalIncentive: number;
}

export function aggregateAttendanceRecords(
  rows: AttendanceIncentiveRow[],
): AggregatedAttendanceSummary {
  let presentDays = 0;
  let leaveDays = 0;
  let absentDays = 0;
  let totalIncentive = 0;

  for (const row of rows) {
    if (row.status === 'PRESENT') {
      presentDays += 1;
      totalIncentive += Number(row.incentiveAmount) || 0;
    } else if (row.status === 'LEAVE') {
      leaveDays += 1;
    } else if (row.status === 'ABSENT') {
      absentDays += 1;
    }
  }

  return {
    presentDays,
    leaveDays,
    absentDays,
    recordedDays: presentDays + leaveDays + absentDays,
    totalIncentive,
  };
}

export function formatDisplayDate(
  isoDate: string,
  format: string = 'DD-MM-YYYY',
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '—';
  const [y, m, d] = isoDate.split('-');
  if (format === 'YYYY-MM-DD') return `${y}-${m}-${d}`;
  if (format === 'DD MMM YYYY') {
    const monthIdx = parseInt(m, 10) - 1;
    return `${d} ${MONTH_SHORT_NAMES[monthIdx] ?? m} ${y}`;
  }
  return `${d}-${m}-${y}`;
}

export function formatCurrency(amount: number, symbol: string = '₹'): string {
  const num = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `${symbol}${num.toLocaleString('en-IN')}`;
}

export interface BackupValidationResult {
  valid: boolean;
  error?: string;
}

export function validateBackupPayload(payload: unknown): BackupValidationResult {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Backup file must be a valid JSON object.' };
  }
  const obj = payload as Record<string, unknown>;
  if (typeof obj.version !== 'string' || !obj.data || typeof obj.data !== 'object') {
    return { valid: false, error: 'Backup file is missing required version or data envelope.' };
  }
  const data = obj.data as Record<string, unknown>;
  const requiredArrays = ['departments', 'employees', 'attendance', 'incentiveRecords'];
  for (const key of requiredArrays) {
    if (!Array.isArray(data[key])) {
      return { valid: false, error: `Backup data is missing a valid "${key}" array.` };
    }
  }
  if ((data.departments as unknown[]).length === 0) {
    return { valid: false, error: 'Backup must contain at least one department.' };
  }
  for (const emp of data.employees as Record<string, unknown>[]) {
    if (
      !emp ||
      typeof emp.employeeCode !== 'string' ||
      typeof emp.name !== 'string' ||
      typeof emp.joiningDate !== 'string'
    ) {
      return { valid: false, error: 'Backup contains malformed employee records.' };
    }
  }
  for (const att of data.attendance as Record<string, unknown>[]) {
    if (
      !att ||
      typeof att.attendanceDate !== 'string' ||
      !isValidIsoDate(att.attendanceDate) ||
      !['PRESENT', 'LEAVE', 'ABSENT'].includes(String(att.status))
    ) {
      return { valid: false, error: 'Backup contains invalid attendance records.' };
    }
  }
  return { valid: true };
}

export interface RegistrationValidationInput {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
}

export interface RegistrationValidationResult {
  valid: boolean;
  error?: string;
}

export function validateRegistrationInput(
  input: RegistrationValidationInput,
): RegistrationValidationResult {
  const fullName = input.fullName.trim();
  const email = input.email.trim();
  const password = input.password;
  const confirmPassword = input.confirmPassword;

  if (fullName.length < 2) {
    return { valid: false, error: 'Please enter your full name (at least 2 characters).' };
  }
  if (fullName.length > 100) {
    return { valid: false, error: 'Full name must be 100 characters or fewer.' };
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (password !== confirmPassword) {
    return { valid: false, error: 'Passwords do not match. Please confirm your password.' };
  }
  return { valid: true };
}

