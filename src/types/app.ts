import type { AttendanceStatus, EmployeeStatus } from '../utils/attendanceLogic';

export interface AdminUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  photoURL?: string;
  role: string;
  authProvider: 'firebase' | 'google' | 'password';
  emailVerified?: boolean;
}

export interface AppSettings {
  id: number;
  hotelName: string;
  hotelLogo: string;
  dailyIncentiveAmount: number;
  reportingYearStartMonth: number;
  reportingYearEndMonth: number;
  dateFormat: string;
  currencySymbol: string;
}

export interface DepartmentItem {
  id: number;
  code: string;
  name: string;
  displayOrder: number;
}

export interface DepartmentSummaryCard extends DepartmentItem {
  totalEmployees: number;
  presentToday: number;
  leaveToday: number;
  absentToday: number;
  unmarkedToday: number;
  todayIncentive: number;
}

export interface DashboardRecentActivity {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  attendanceDate: string;
  status: AttendanceStatus;
  incentiveAmount: number;
}

export interface DashboardMonthlyChartPoint {
  key: string;
  shortLabel: string;
  present: number;
  leave: number;
  absent: number;
  incentive: number;
}

export interface DashboardPayload {
  date: string;
  reportingYear: {
    startYear: number;
    shortLabel: string;
    label: string;
  };
  summary: {
    totalEmployees: number;
    archivedEmployees: number;
    todayPresent: number;
    todayLeave: number;
    todayAbsent: number;
    todayIncentive: number;
    currentMonthPresent: number;
    currentMonthLeave: number;
    currentMonthAbsent: number;
    currentMonthIncentive: number;
    totalYearlyIncentive: number;
  };
  departments: DepartmentSummaryCard[];
  monthlyChart: DashboardMonthlyChartPoint[];
  recentActivity: DashboardRecentActivity[];
}

export interface EmployeeRow {
  id: number;
  employeeCode: string;
  name: string;
  mobile: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  joiningDate: string;
  address: string | null;
  status: EmployeeStatus;
  archivedAt: string | null;
  totalPresentDays?: number;
  totalLeaveDays?: number;
  totalAbsentDays?: number;
  totalIncentiveEarned?: number;
}

export interface AttendanceSheetRow {
  employeeId: number;
  employeeCode: string;
  name: string;
  mobile: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  employeeStatus: EmployeeStatus;
  attendanceId: number | null;
  status: AttendanceStatus | null;
  notes: string;
  incentiveAmount: number;
  rateApplied: number | null;
}

export interface AttendanceSheetPayload {
  date: string;
  dailyIncentiveAmount: number;
  rows: AttendanceSheetRow[];
}

export interface EmployeeProfilePayload {
  employee: EmployeeRow;
  dailyIncentiveRate: number;
  lifetimeSummary: {
    presentDays: number;
    leaveDays: number;
    absentDays: number;
    recordedDays: number;
    totalIncentive: number;
  };
  selectedMonth: {
    year: number;
    month: number;
    startDate: string;
    endDate: string;
    summary: {
      presentDays: number;
      leaveDays: number;
      absentDays: number;
      recordedDays: number;
      totalIncentive: number;
    };
    calendarRecords: Array<{
      id: number;
      attendanceDate: string;
      status: AttendanceStatus;
      notes: string;
      incentiveAmount: number;
      rateApplied: number;
    }>;
  };
  selectedReportingYear: {
    startYear: number;
    endYear: number;
    startDate: string;
    endDate: string;
    shortLabel: string;
    label: string;
    summary: {
      presentDays: number;
      leaveDays: number;
      absentDays: number;
      recordedDays: number;
      totalIncentive: number;
    };
    months: Array<{
      year: number;
      month: number;
      key: string;
      monthName: string;
      fullLabel: string;
      shortLabel: string;
      presentDays: number;
      leaveDays: number;
      absentDays: number;
      incentiveAmount: number;
    }>;
  };
  availableReportingYears: number[];
  history: Array<{
    id: number;
    attendanceDate: string;
    status: AttendanceStatus;
    notes: string;
    incentiveAmount: number;
    rateApplied: number;
  }>;
}

export interface DailyReportPayload {
  date: string;
  dailyIncentiveRate: number;
  totals: {
    totalEmployees: number;
    present: number;
    leave: number;
    absent: number;
    unmarked: number;
    totalIncentive: number;
  };
  departments: Array<{
    departmentId: number;
    code: string;
    departmentName: string;
    totalEmployees: number;
    present: number;
    leave: number;
    absent: number;
    unmarked: number;
    incentiveAmount: number;
  }>;
  employees: Array<{
    employeeId: number;
    employeeCode: string;
    name: string;
    mobile: string;
    departmentId: number;
    departmentName: string;
    employeeStatus: string;
    attendanceStatus: AttendanceStatus | 'UNMARKED';
    incentiveAmount: number;
    notes: string;
  }>;
}

export interface MonthSnapshot {
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  totals: {
    totalEmployees: number;
    presentRecords: number;
    leaveRecords: number;
    absentRecords: number;
    totalIncentive: number;
  };
  departments: Array<{
    departmentId: number;
    code: string;
    departmentName: string;
    totalEmployees: number;
    presentRecords: number;
    leaveRecords: number;
    absentRecords: number;
    incentiveAmount: number;
  }>;
  employees: Array<{
    employeeId: number;
    employeeCode: string;
    name: string;
    departmentId: number;
    departmentName: string;
    employeeStatus: string;
    presentDays: number;
    leaveDays: number;
    absentDays: number;
    incentiveAmount: number;
  }>;
}

export interface MonthlyReportPayload {
  current: MonthSnapshot;
  comparison: MonthSnapshot;
}

export interface YearlySnapshot {
  bounds: {
    startYear: number;
    endYear: number;
    startDate: string;
    endDate: string;
    shortLabel: string;
    label: string;
  };
  totals: {
    totalEmployees: number;
    presentDays: number;
    leaveDays: number;
    absentDays: number;
    totalIncentive: number;
  };
  monthlyBreakdown: Array<{
    key: string;
    year: number;
    month: number;
    monthName: string;
    shortLabel: string;
    fullLabel: string;
    presentDays: number;
    leaveDays: number;
    absentDays: number;
    incentiveAmount: number;
  }>;
  departments: Array<{
    departmentId: number;
    code: string;
    departmentName: string;
    totalEmployees: number;
    presentDays: number;
    leaveDays: number;
    absentDays: number;
    incentiveAmount: number;
  }>;
  employees: Array<{
    employeeId: number;
    employeeCode: string;
    name: string;
    departmentId: number;
    departmentName: string;
    employeeStatus: string;
    presentDays: number;
    leaveDays: number;
    absentDays: number;
    incentiveAmount: number;
  }>;
}

export interface YearlyReportPayload {
  dailyIncentiveRate: number;
  availableYears: number[];
  current: YearlySnapshot;
  previous: YearlySnapshot;
}

export interface GlobalSearchResult {
  id: number;
  employeeCode: string;
  name: string;
  mobile: string;
  departmentId: number;
  departmentName: string;
  status: EmployeeStatus;
}

export type ActiveRoute =
  | { page: 'dashboard' }
  | { page: 'department'; departmentCode: string }
  | { page: 'all-employees' }
  | { page: 'daily-attendance'; departmentId?: number; date?: string }
  | { page: 'individual-reports'; employeeId?: number }
  | { page: 'employee-profile'; employeeId: number; initialTab?: 'overview' | 'monthly' | 'yearly' | 'history' }
  | { page: 'daily-report' }
  | { page: 'monthly-report' }
  | { page: 'yearly-report' }
  | { page: 'incentive-statements'; employeeId?: number }
  | { page: 'backup' }
  | { page: 'settings' };
