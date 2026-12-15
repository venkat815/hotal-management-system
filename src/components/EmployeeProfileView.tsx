import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  FileSpreadsheet,
  Printer,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type {
  ActiveRoute,
  AppSettings,
  DepartmentItem,
  EmployeeProfilePayload,
} from '../types/app';
import {
  formatCurrency,
  formatDisplayDate,
  getDaysInMonth,
  getReportingYearForDate,
  getTodayIsoDate,
  MONTH_NAMES,
} from '../utils/attendanceLogic';
import { exportReportToPdf, exportToExcel } from '../utils/exporters';
import type {
  ActionEffectType,
  EffectOrigin,
} from '../utils/effectAnimations';
import type { FoodAnimationCategory } from '../utils/shortcutsAndAnimations';
import { EmployeeFormModal } from './EmployeeFormModal';

interface EmployeeProfileViewProps {
  employeeId: number;
  initialTab?: 'overview' | 'monthly' | 'yearly' | 'history';
  settings: AppSettings;
  departments: DepartmentItem[];
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onTriggerFoodAnimation?: (category: FoodAnimationCategory) => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
}

export const EmployeeProfileView: React.FC<EmployeeProfileViewProps> = ({
  employeeId,
  initialTab = 'overview',
  settings,
  departments,
  onNavigate,
  onNotify,
  onTriggerFoodAnimation,
  onTriggerActionEffect,
}) => {
  const today = getTodayIsoDate();
  const [todayY, todayM] = today.split('-').map(Number);

  const [selectedMonth, setSelectedMonth] = useState<number>(todayM);
  const [selectedYear, setSelectedYear] = useState<number>(todayY);
  const [selectedReportingYear, setSelectedReportingYear] = useState<number>(
    getReportingYearForDate(today, settings.reportingYearStartMonth),
  );
  const [activeTab, setActiveTab] = useState<
    'overview' | 'monthly' | 'yearly' | 'history'
  >(initialTab);

  const [profile, setProfile] = useState<EmployeeProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        month: String(selectedMonth),
        year: String(selectedYear),
        reportingYear: String(selectedReportingYear),
      });
      const data = await apiRequest<EmployeeProfilePayload>(
        `/api/employees/${employeeId}/profile?${params.toString()}`,
      );
      setProfile(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load employee profile.',
      );
    } finally {
      setLoading(false);
    }
  }, [employeeId, selectedMonth, selectedYear, selectedReportingYear]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, employeeId]);

  const calendarCells = useMemo(() => {
    const daysCount = getDaysInMonth(selectedYear, selectedMonth);
    const firstWeekday = new Date(
      Date.UTC(selectedYear, selectedMonth - 1, 1),
    ).getUTCDay();
    const recordByDate = new Map(
      (profile?.selectedMonth.calendarRecords || []).map((r) => [
        r.attendanceDate,
        r,
      ]),
    );
    const cells: Array<{
      day: number | null;
      isoDate?: string;
      status?: 'PRESENT' | 'LEAVE' | 'ABSENT' | null;
      incentiveAmount?: number;
    }> = [];

    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ day: null });
    }
    const mm = String(selectedMonth).padStart(2, '0');
    for (let d = 1; d <= daysCount; d++) {
      const dd = String(d).padStart(2, '0');
      const iso = `${selectedYear}-${mm}-${dd}`;
      const rec = recordByDate.get(iso);
      cells.push({
        day: d,
        isoDate: iso,
        status: rec?.status ?? null,
        incentiveAmount: rec?.incentiveAmount ?? 0,
      });
    }
    return cells;
  }, [selectedYear, selectedMonth, profile]);

  const handleDownloadMonthlyPdf = () => {
    if (!profile) return;
    const emp = profile.employee;
    const monthLabel = `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;
    const mSum = profile.selectedMonth.summary;
    exportReportToPdf({
      hotelName: settings.hotelName,
      reportTitle: `Individual Monthly Attendance & Incentive Report — ${monthLabel}`,
      subtitle: `${emp.name} (${emp.employeeCode}) · ${emp.departmentName}`,
      metaRows: [
        ['Employee Name', emp.name],
        ['Employee ID', emp.employeeCode],
        ['Department', emp.departmentName],
        ['Mobile', emp.mobile],
        ['Month', monthLabel],
        [
          'Monthly Incentive',
          formatCurrency(mSum.totalIncentive, settings.currencySymbol),
        ],
      ],
      sections: [
        {
          title: 'Monthly Attendance Summary',
          headers: ['Present Days', 'Leave Days', 'Absent Days', 'Daily Rate', 'Total Incentive Earned'],
          rows: [
            [
              mSum.presentDays,
              mSum.leaveDays,
              mSum.absentDays,
              formatCurrency(profile.dailyIncentiveRate, settings.currencySymbol),
              formatCurrency(mSum.totalIncentive, settings.currencySymbol),
            ],
          ],
        },
        {
          title: 'Daily Attendance Log',
          headers: ['Date', 'Status', 'Incentive', 'Notes'],
          rows: profile.selectedMonth.calendarRecords.map((r) => [
            formatDisplayDate(r.attendanceDate, settings.dateFormat),
            r.status,
            formatCurrency(r.incentiveAmount, settings.currencySymbol),
            r.notes || '—',
          ]),
        },
      ],
      filename: `${emp.employeeCode}_Monthly_Report_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.pdf`,
    });
    onNotify('success', 'Monthly employee report PDF downloaded.');
  };

  const handleDownloadMonthlyExcel = () => {
    if (!profile) return;
    const emp = profile.employee;
    const monthLabel = `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;
    const mSum = profile.selectedMonth.summary;
    exportToExcel(
      [
        {
          sheetName: 'Monthly Summary',
          rows: [
            {
              'Employee ID': emp.employeeCode,
              'Employee Name': emp.name,
              Department: emp.departmentName,
              Month: monthLabel,
              'Present Days': mSum.presentDays,
              'Leave Days': mSum.leaveDays,
              'Absent Days': mSum.absentDays,
              'Daily Rate': profile.dailyIncentiveRate,
              'Total Incentive Earned': mSum.totalIncentive,
            },
          ],
        },
        {
          sheetName: 'Daily Records',
          rows: profile.selectedMonth.calendarRecords.map((r) => ({
            Date: r.attendanceDate,
            Status: r.status,
            Incentive: r.incentiveAmount,
            Notes: r.notes || '',
          })),
        },
      ],
      `${emp.employeeCode}_Monthly_Report_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.xlsx`,
    );
    onNotify('success', 'Monthly employee report Excel downloaded.');
  };

  const handleDownloadYearlyPdf = () => {
    if (!profile) return;
    const emp = profile.employee;
    const yr = profile.selectedReportingYear;
    exportReportToPdf({
      hotelName: settings.hotelName,
      reportTitle: 'Employee Yearly Incentive Statement',
      subtitle: `Reporting Year: ${yr.label}`,
      metaRows: [
        ['Employee Name', emp.name],
        ['Employee ID', emp.employeeCode],
        ['Department', emp.departmentName],
        ['Reporting Year', yr.label],
        ['Daily Incentive', formatCurrency(profile.dailyIncentiveRate, settings.currencySymbol)],
        [
          'Total Yearly Incentive',
          formatCurrency(yr.summary.totalIncentive, settings.currencySymbol),
        ],
      ],
      sections: [
        {
          title: 'Month-Wise Attendance & Incentive Statement (November – October)',
          headers: ['Month', 'Present', 'Leave', 'Absent', 'Incentive'],
          rows: yr.months.map((m) => [
            m.fullLabel,
            m.presentDays,
            m.leaveDays,
            m.absentDays,
            formatCurrency(m.incentiveAmount, settings.currencySymbol),
          ]),
          foot: [
            [
              'TOTAL YEARLY',
              yr.summary.presentDays,
              yr.summary.leaveDays,
              yr.summary.absentDays,
              formatCurrency(yr.summary.totalIncentive, settings.currencySymbol),
            ],
          ],
        },
      ],
      filename: `${emp.employeeCode}_Yearly_Statement_${yr.startYear}_${yr.endYear}.pdf`,
    });
    onNotify('success', 'Yearly incentive statement PDF downloaded.');
  };

  const handleDownloadYearlyExcel = () => {
    if (!profile) return;
    const emp = profile.employee;
    const yr = profile.selectedReportingYear;
    exportToExcel(
      [
        {
          sheetName: 'Yearly Statement',
          rows: [
            ...yr.months.map((m) => ({
              Month: m.fullLabel,
              Present: m.presentDays,
              Leave: m.leaveDays,
              Absent: m.absentDays,
              Incentive: m.incentiveAmount,
            })),
            {
              Month: 'TOTAL YEARLY',
              Present: yr.summary.presentDays,
              Leave: yr.summary.leaveDays,
              Absent: yr.summary.absentDays,
              Incentive: yr.summary.totalIncentive,
            },
          ],
        },
      ],
      `${emp.employeeCode}_Yearly_Statement_${yr.startYear}_${yr.endYear}.xlsx`,
    );
    onNotify('success', 'Yearly incentive statement Excel downloaded.');
  };

  if (loading && !profile) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
        Loading employee profile...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'all-employees' })}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#0B192C] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Employees
        </button>
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error || 'Employee record not found.'}
        </div>
      </div>
    );
  }

  const emp = profile.employee;
  const monthLabel = `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`;
  const yr = profile.selectedReportingYear;

  return (
    <div className="space-y-6 print-container">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <button
          type="button"
          onClick={() => onNavigate({ page: 'all-employees' })}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Employee List</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Edit Profile</span>
          </button>
          <button
            type="button"
            onClick={
              activeTab === 'yearly'
                ? handleDownloadYearlyPdf
                : handleDownloadMonthlyPdf
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={
              activeTab === 'yearly'
                ? handleDownloadYearlyExcel
                : handleDownloadMonthlyExcel
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Download Excel</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Employee Header Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <p className="font-mono-num text-xs font-semibold text-slate-500">
              {emp.employeeCode} · {emp.departmentName}
            </p>
            <h1 className="font-display text-2xl font-bold text-[#0B192C] mt-1">
              {emp.name}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Mobile: <span className="font-mono-num">{emp.mobile}</span> · Joined:{' '}
              <span className="font-mono-num">
                {formatDisplayDate(emp.joiningDate, settings.dateFormat)}
              </span>{' '}
              · Status:{' '}
              <strong
                className={
                  emp.status === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-500'
                }
              >
                {emp.status === 'ACTIVE' ? 'Active' : 'Inactive (Archived)'}
              </strong>
            </p>
            {emp.address && (
              <p className="text-xs text-slate-500 mt-1">Address: {emp.address}</p>
            )}
          </div>

          <div className="bg-[#0B192C] text-white rounded-xl px-5 py-4 min-w-[220px]">
            <p className="text-xs text-slate-300">Total Incentive Earned (All Time)</p>
            <p className="font-mono-num text-2xl font-bold mt-1">
              {formatCurrency(
                profile.lifetimeSummary.totalIncentive,
                settings.currencySymbol,
              )}
            </p>
            <p className="text-[11px] text-slate-300 mt-1">
              {profile.lifetimeSummary.presentDays} Present Days · Daily Rate{' '}
              {formatCurrency(profile.dailyIncentiveRate, settings.currencySymbol)}
            </p>
          </div>
        </div>

        {/* Lifetime Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-5">
          <div>
            <p className="text-xs text-slate-500">Total Present Days</p>
            <p className="font-mono-num text-xl font-bold text-emerald-700 mt-0.5">
              {profile.lifetimeSummary.presentDays}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Leave Days</p>
            <p className="font-mono-num text-xl font-bold text-amber-700 mt-0.5">
              {profile.lifetimeSummary.leaveDays}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Total Absent Days</p>
            <p className="font-mono-num text-xl font-bold text-red-700 mt-0.5">
              {profile.lifetimeSummary.absentDays}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Recorded Days</p>
            <p className="font-mono-num text-xl font-bold text-[#0B192C] mt-0.5">
              {profile.lifetimeSummary.recordedDays}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Selected Month Incentive</p>
            <p className="font-mono-num text-xl font-bold text-[#0B192C] mt-0.5">
              {formatCurrency(
                profile.selectedMonth.summary.totalIncentive,
                settings.currencySymbol,
              )}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">
              Yearly ({yr.shortLabel})
            </p>
            <p className="font-mono-num text-xl font-bold text-[#0B192C] mt-0.5">
              {formatCurrency(yr.summary.totalIncentive, settings.currencySymbol)}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Employee profile reports"
        className="flex flex-wrap items-center gap-1.5 p-1 bg-white border border-slate-200 rounded-xl no-print"
      >
        {(
          [
            { id: 'overview', label: 'Attendance Calendar' },
            { id: 'monthly', label: 'Individual Monthly Report' },
            { id: 'yearly', label: 'Yearly Incentive Statement (Nov–Oct)' },
            { id: 'history', label: 'Attendance History' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={(e) => {
              if (tab.id === 'yearly') {
                const rect = e.currentTarget.getBoundingClientRect();
                onTriggerActionEffect?.('INCENTIVE', {
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 2,
                });
              }
              setActiveTab(tab.id);
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#0B192C] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Attendance Calendar */}
      {activeTab === 'overview' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B192C]">
                Attendance Calendar — {monthLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Green = Present ({settings.currencySymbol}
                {profile.dailyIncentiveRate}) · Yellow = Leave · Red = Absent · Grey =
                No Attendance Record
              </p>
            </div>

            <div className="flex items-center gap-2 no-print">
              <label htmlFor="profile-cal-month" className="sr-only">
                Select Month
              </label>
              <select
                id="profile-cal-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <label htmlFor="profile-cal-year" className="sr-only">
                Select Year
              </label>
              <select
                id="profile-cal-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg bg-white"
              >
                {Array.from({ length: 7 }, (_, i) => todayY - 3 + i).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs font-semibold text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-1.5">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarCells.map((cell, idx) => {
              if (!cell.day) {
                return <div key={`empty-${idx}`} className="h-20 rounded-lg bg-slate-50/40" />;
              }
              let boxClass = 'bg-slate-100 border-slate-200 text-slate-600';
              let statusLabel = 'No Record';
              if (cell.status === 'PRESENT') {
                boxClass = 'bg-emerald-50 border-emerald-300 text-emerald-900';
                statusLabel = 'PRESENT';
              } else if (cell.status === 'LEAVE') {
                boxClass = 'bg-amber-50 border-amber-300 text-amber-900';
                statusLabel = 'LEAVE';
              } else if (cell.status === 'ABSENT') {
                boxClass = 'bg-red-50 border-red-300 text-red-900';
                statusLabel = 'ABSENT';
              }

              return (
                <div
                  key={cell.isoDate}
                  className={`h-20 rounded-lg border p-2 flex flex-col justify-between ${boxClass}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-num text-xs font-bold">
                      {cell.day}
                    </span>
                    {cell.status === 'PRESENT' && (
                      <span className="font-mono-num text-[11px] font-semibold text-emerald-800">
                        {formatCurrency(
                          cell.incentiveAmount ?? 0,
                          settings.currencySymbol,
                        )}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] font-semibold tracking-wide truncate">
                    {statusLabel}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: Individual Monthly Report */}
      {activeTab === 'monthly' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B192C]">
                Individual Monthly Report — {monthLabel}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Formula: Monthly Incentive = Monthly Present Days ×{' '}
                {formatCurrency(profile.dailyIncentiveRate, settings.currencySymbol)}
              </p>
            </div>
            <div className="flex items-center gap-2 no-print">
              <select
                aria-label="Report month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {MONTH_NAMES.map((m, idx) => (
                  <option key={m} value={idx + 1}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                aria-label="Report year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg bg-white"
              >
                {Array.from({ length: 7 }, (_, i) => todayY - 3 + i).map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Present Days</p>
              <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
                {profile.selectedMonth.summary.presentDays}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Leave Days</p>
              <p className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
                {profile.selectedMonth.summary.leaveDays}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Total Absent Days</p>
              <p className="font-mono-num text-2xl font-bold text-red-700 mt-1">
                {profile.selectedMonth.summary.absentDays}
              </p>
            </div>
            <div className="bg-[#0B192C] text-white rounded-lg p-4">
              <p className="text-xs text-slate-300">Monthly Incentive Earned</p>
              <p className="font-mono-num text-2xl font-bold mt-1">
                {formatCurrency(
                  profile.selectedMonth.summary.totalIncentive,
                  settings.currencySymbol,
                )}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">Attendance</th>
                  <th className="py-2.5 px-4 text-right">Incentive</th>
                  <th className="py-2.5 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.selectedMonth.calendarRecords.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-500 text-xs">
                      No attendance records saved for {monthLabel}.
                    </td>
                  </tr>
                ) : (
                  profile.selectedMonth.calendarRecords.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4 font-mono-num text-xs">
                        {formatDisplayDate(r.attendanceDate, settings.dateFormat)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            r.status === 'PRESENT'
                              ? 'text-emerald-700'
                              : r.status === 'LEAVE'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                        {formatCurrency(r.incentiveAmount, settings.currencySymbol)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">
                        {r.notes || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Individual Yearly Incentive Statement (November 1 – October 31) */}
      {activeTab === 'yearly' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B192C]">
                Employee Yearly Incentive Statement
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Reporting Period: <strong>{yr.label}</strong> (November 1 to October
                31)
              </p>
            </div>

            <div className="flex items-center gap-2 no-print">
              <label
                htmlFor="profile-reporting-year"
                className="text-xs font-medium text-slate-600"
              >
                Reporting Year
              </label>
              <select
                id="profile-reporting-year"
                value={selectedReportingYear}
                onChange={(e) => setSelectedReportingYear(Number(e.target.value))}
                className="px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg bg-white"
              >
                {Array.from(
                  new Set([
                    selectedReportingYear,
                    selectedReportingYear - 1,
                    selectedReportingYear + 1,
                    ...profile.availableReportingYears,
                  ]),
                )
                  .sort((a, b) => b - a)
                  .map((y) => (
                    <option key={y} value={y}>
                      Nov {y} – Oct {y + 1}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="text-xs font-semibold text-slate-500">
                Employee Information
              </p>
              <p className="font-semibold text-[#0B192C]">{emp.name}</p>
              <p className="font-mono-num text-xs text-slate-600">
                {emp.employeeCode} · {emp.departmentName}
              </p>
              <p className="text-xs text-slate-500">Year: {yr.shortLabel}</p>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-1">
              <p className="text-xs font-semibold text-slate-500">
                Yearly Attendance Summary
              </p>
              <p className="text-xs text-emerald-700 font-semibold">
                Present Days:{' '}
                <span className="font-mono-num">{yr.summary.presentDays}</span>
              </p>
              <p className="text-xs text-amber-700 font-semibold">
                Leave Days:{' '}
                <span className="font-mono-num">{yr.summary.leaveDays}</span>
              </p>
              <p className="text-xs text-red-700 font-semibold">
                Absent Days:{' '}
                <span className="font-mono-num">{yr.summary.absentDays}</span>
              </p>
            </div>

            <div className="bg-[#0B192C] text-white rounded-lg p-4 space-y-1">
              <p className="text-xs text-slate-300">Yearly Incentive Summary</p>
              <p className="text-xs text-slate-300">
                Daily Incentive:{' '}
                <span className="font-mono-num font-semibold text-white">
                  {formatCurrency(profile.dailyIncentiveRate, settings.currencySymbol)}
                </span>
              </p>
              <p className="font-mono-num text-2xl font-bold pt-1">
                {formatCurrency(yr.summary.totalIncentive, settings.currencySymbol)}
              </p>
              <p className="text-[11px] text-slate-300">
                Total Yearly Incentive Earned
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#0B192C] text-white text-xs font-semibold">
                  <th className="py-3 px-4">Month</th>
                  <th className="py-3 px-4 text-right">Present</th>
                  <th className="py-3 px-4 text-right">Leave</th>
                  <th className="py-3 px-4 text-right">Absent</th>
                  <th className="py-3 px-4 text-right">Incentive</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {yr.months.map((m) => (
                  <tr key={m.key} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-medium text-[#0B192C]">
                      {m.fullLabel}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-medium">
                      {m.presentDays}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">
                      {m.leaveDays}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-red-700">
                      {m.absentDays}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                      {formatCurrency(m.incentiveAmount, settings.currencySymbol)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B192C]">
                  <td className="py-3 px-4 text-xs">TOTAL YEARLY STATEMENT</td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-800">
                    {yr.summary.presentDays}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-800">
                    {yr.summary.leaveDays}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-red-800">
                    {yr.summary.absentDays}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-base">
                    {formatCurrency(yr.summary.totalIncentive, settings.currencySymbol)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Complete Attendance History */}
      {activeTab === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display text-base font-bold text-[#0B192C]">
              Complete Attendance &amp; Incentive Ledger ({profile.history.length} records)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Rate Applied</th>
                  <th className="py-3 px-4 text-right">Incentive Credited</th>
                  <th className="py-3 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {profile.history.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-slate-500 text-xs">
                      No historical attendance records recorded for this employee yet.
                    </td>
                  </tr>
                ) : (
                  profile.history.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono-num text-xs font-medium">
                        {formatDisplayDate(h.attendanceDate, settings.dateFormat)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`text-xs font-semibold ${
                            h.status === 'PRESENT'
                              ? 'text-emerald-700'
                              : h.status === 'LEAVE'
                                ? 'text-amber-700'
                                : 'text-red-700'
                          }`}
                        >
                          {h.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-slate-600">
                        {formatCurrency(h.rateApplied, settings.currencySymbol)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                        {formatCurrency(h.incentiveAmount, settings.currencySymbol)}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-500">
                        {h.notes || '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <EmployeeFormModal
        open={editOpen}
        departments={departments}
        editingEmployee={emp}
        onTriggerFoodAnimation={onTriggerFoodAnimation}
        onTriggerActionEffect={onTriggerActionEffect}
        onClose={() => setEditOpen(false)}
        onSaved={() => {
          onNotify('success', 'Employee profile updated.');
          loadProfile();
        }}
      />
    </div>
  );
};
