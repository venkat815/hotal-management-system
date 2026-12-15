import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  CalendarDays,
  Clock,
  IndianRupee,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, ApiError } from '../lib/api';
import type {
  ActiveRoute,
  AppSettings,
  DashboardPayload,
  DepartmentItem,
  EmployeeRow,
} from '../types/app';
import {
  formatCurrency,
  formatDisplayDate,
  getTodayIsoDate,
} from '../utils/attendanceLogic';
import { EmployeeFormModal } from './EmployeeFormModal';
import type {
  ActionEffectType,
  EffectOrigin,
} from '../utils/effectAnimations';
import type { FoodAnimationCategory } from '../utils/shortcutsAndAnimations';

interface DashboardViewProps {
  settings: AppSettings;
  departments: DepartmentItem[];
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onTriggerFoodAnimation?: (category: FoodAnimationCategory) => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  departments,
  onNavigate,
  onNotify,
  onTriggerFoodAnimation,
  onTriggerActionEffect,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayIsoDate());
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  const loadDashboard = useCallback(async (dateStr: string) => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiRequest<DashboardPayload>(
        `/api/dashboard?date=${encodeURIComponent(dateStr)}`,
      );
      setData(payload);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(selectedDate);
  }, [selectedDate, loadDashboard]);

  const handleEmployeeAdded = (emp: EmployeeRow) => {
    onNotify('success', `Added ${emp.name} (${emp.employeeCode}) to ${emp.departmentName}.`);
    loadDashboard(selectedDate);
  };

  return (
    <div className="space-y-8">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B192C] tracking-tight">
            {settings.hotelName} Operations Overview
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Daily attendance, department headcount, and {settings.currencySymbol}
            {settings.dailyIncentiveAmount} daily incentive summary for{' '}
            <span className="font-medium text-slate-800">
              {formatDisplayDate(selectedDate, settings.dateFormat)}
            </span>
            {data ? ` · Reporting Year ${data.reportingYear.shortLabel}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
            <CalendarDays className="w-4 h-4 text-slate-500" />
            <label htmlFor="dashboard-date" className="sr-only">
              Select Dashboard Date
            </label>
            <input
              id="dashboard-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-sm font-mono-num text-[#0B192C] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => setAddModalOpen(true)}
            title="Add Employee (Ctrl+A)"
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onNavigate({ page: 'daily-attendance', date: selectedDate })
            }
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>Mark Daily Attendance</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* 7 Summary Cards */}
      <section aria-label="Attendance and Incentive Summary">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Total Employees</span>
              <Users className="w-4 h-4 text-slate-400" />
            </div>
            <p className="font-mono-num text-3xl font-bold text-[#0B192C] mt-2">
              {loading ? '—' : data?.summary.totalEmployees ?? 0}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Active staff
              {data && data.summary.archivedEmployees > 0
                ? ` · ${data.summary.archivedEmployees} archived`
                : ' across 7 departments'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-emerald-700 text-xs font-medium">
              <span>Today&apos;s Present</span>
              <span className="font-mono-num">PRESENT</span>
            </div>
            <p className="font-mono-num text-3xl font-bold text-emerald-700 mt-2">
              {loading ? '—' : data?.summary.todayPresent ?? 0}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Eligible for {settings.currencySymbol}
              {settings.dailyIncentiveAmount} daily incentive
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-amber-700 text-xs font-medium">
              <span>Today&apos;s Leave</span>
              <span className="font-mono-num">LEAVE</span>
            </div>
            <p className="font-mono-num text-3xl font-bold text-amber-700 mt-2">
              {loading ? '—' : data?.summary.todayLeave ?? 0}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Approved leave · {settings.currencySymbol}0 incentive
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="flex items-center justify-between text-red-700 text-xs font-medium">
              <span>Today&apos;s Absent</span>
              <span className="font-mono-num">ABSENT</span>
            </div>
            <p className="font-mono-num text-3xl font-bold text-red-700 mt-2">
              {loading ? '—' : data?.summary.todayAbsent ?? 0}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Unscheduled absence · {settings.currencySymbol}0 incentive
            </p>
          </div>
        </div>

        {/* Row 2: Incentive & Current Month Attendance Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          <button
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onTriggerActionEffect?.('INCENTIVE', {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              });
            }}
            className="text-left bg-[#0B192C] text-white rounded-xl p-5 border border-[#13294B] hover:border-[#C89B3C] transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-300 text-xs font-medium">
              <span>Today&apos;s Incentive Amount</span>
              <IndianRupee className="w-4 h-4 text-[#C89B3C]" />
            </div>
            <p className="font-mono-num text-3xl font-bold text-white mt-2">
              {loading
                ? '—'
                : formatCurrency(
                    data?.summary.todayIncentive ?? 0,
                    settings.currencySymbol,
                  )}
            </p>
            <p className="text-xs text-slate-300 mt-1.5">
              Calculated from Present records on{' '}
              {formatDisplayDate(selectedDate, settings.dateFormat)}
            </p>
          </button>

          <button
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onTriggerActionEffect?.('INCENTIVE', {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              });
            }}
            className="text-left bg-white border border-slate-200 hover:border-[#C89B3C] rounded-xl p-5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Current Month Attendance &amp; Incentive</span>
              <IndianRupee className="w-4 h-4 text-slate-400" />
            </div>
            <p className="font-mono-num text-3xl font-bold text-[#0B192C] mt-2">
              {loading
                ? '—'
                : formatCurrency(
                    data?.summary.currentMonthIncentive ?? 0,
                    settings.currencySymbol,
                  )}
            </p>
            <p className="text-xs text-slate-500 mt-1.5 font-mono-num">
              Present: {data?.summary.currentMonthPresent ?? 0} · Leave:{' '}
              {data?.summary.currentMonthLeave ?? 0} · Absent:{' '}
              {data?.summary.currentMonthAbsent ?? 0}
            </p>
          </button>

          <button
            type="button"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onTriggerActionEffect?.('INCENTIVE', {
                x: rect.left + rect.width / 2,
                y: rect.top + rect.height / 2,
              });
            }}
            className="text-left bg-white border border-slate-200 hover:border-[#C89B3C] rounded-xl p-5 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
              <span>Total Yearly Incentive Amount</span>
              <IndianRupee className="w-4 h-4 text-slate-400" />
            </div>
            <p className="font-mono-num text-3xl font-bold text-[#0B192C] mt-2">
              {loading
                ? '—'
                : formatCurrency(
                    data?.summary.totalYearlyIncentive ?? 0,
                    settings.currencySymbol,
                  )}
            </p>
            <p className="text-xs text-slate-500 mt-1.5">
              Reporting Year: {data?.reportingYear.label || 'November – October'}
            </p>
          </button>
        </div>
      </section>

      {/* Monthly Attendance Chart & Recent Attendance Activity */}
      <section
        aria-label="Monthly Attendance Analytics and Recent Activity"
        className="grid grid-cols-1 xl:grid-cols-12 gap-6"
      >
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#0B192C]">
                Monthly Attendance Chart ({data?.reportingYear.shortLabel || 'Nov–Oct'})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                November–October reporting year attendance trend across all departments
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'monthly-report' })}
              className="text-xs font-semibold text-[#0B192C] hover:underline whitespace-nowrap cursor-pointer"
            >
              Compare Months
            </button>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data?.monthlyChart || []}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis
                  dataKey="shortLabel"
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#475569' }}
                />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="present" name="Present" fill="#059669" radius={[3, 3, 0, 0]} />
                <Bar dataKey="leave" name="Leave" fill="#D97706" radius={[3, 3, 0, 0]} />
                <Bar dataKey="absent" name="Absent" fill="#DC2626" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <h2 className="font-display text-base font-bold text-[#0B192C]">
                Recent Attendance Activity
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate({ page: 'daily-report' })}
              className="text-xs font-semibold text-[#0B192C] hover:underline cursor-pointer"
            >
              View All
            </button>
          </div>

          {loading ? (
            <div className="flex-1 flex items-center justify-center py-10 text-xs text-slate-500">
              Loading recent attendance activity...
            </div>
          ) : !data || data.recentActivity.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No attendance recorded yet
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Add employees and click Mark Daily Attendance to start tracking ₹10
                daily incentives in Cloud Firestore.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 flex-1 overflow-y-auto max-h-64">
              {data.recentActivity.map((item) => (
                <li
                  key={`${item.employeeId}-${item.attendanceDate}`}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({
                          page: 'employee-profile',
                          employeeId: item.employeeId,
                        })
                      }
                      className="text-sm font-semibold text-[#0B192C] hover:underline truncate block text-left cursor-pointer"
                    >
                      {item.employeeName}
                    </button>
                    <p className="text-xs text-slate-500 font-mono-num truncate">
                      {item.employeeCode} · {item.departmentName} ·{' '}
                      {formatDisplayDate(item.attendanceDate, settings.dateFormat)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-xs font-semibold block ${
                        item.status === 'PRESENT'
                          ? 'text-emerald-700'
                          : item.status === 'LEAVE'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {item.status}
                    </span>
                    <span className="text-[11px] font-mono-num text-slate-500">
                      {formatCurrency(item.incentiveAmount, settings.currencySymbol)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 7 Department Cards */}
      <section aria-label="Hotel Departments">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#0B192C]">
              Departments ({data?.departments.length ?? 7})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any department to manage its employees and mark daily attendance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'daily-report' })}
            className="text-xs font-semibold text-[#0B192C] hover:underline whitespace-nowrap cursor-pointer"
          >
            View Daily Overall Report
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {(data?.departments || []).map((dept) => (
            <button
              key={dept.id}
              type="button"
              onClick={() =>
                onNavigate({ page: 'department', departmentCode: dept.code })
              }
              className="group text-left bg-white border border-slate-200 hover:border-[#0B192C] rounded-xl p-5 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#0B192C]">
                  {dept.name}
                </h3>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#0B192C] group-hover:translate-x-0.5 transition-transform" />
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-y-2.5 gap-x-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Total Staff</span>
                  <span className="font-mono-num font-semibold text-[#0B192C]">
                    {dept.totalEmployees}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-emerald-700 font-medium">Present</span>
                  <span className="font-mono-num font-semibold text-emerald-700">
                    {dept.presentToday}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-amber-700 font-medium">Leave</span>
                  <span className="font-mono-num font-semibold text-amber-700">
                    {dept.leaveToday}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-red-700 font-medium">Absent</span>
                  <span className="font-mono-num font-semibold text-red-700">
                    {dept.absentToday}
                  </span>
                </div>
              </div>

              <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Today&apos;s Incentive</span>
                <span className="font-mono-num font-semibold text-[#0B192C]">
                  {formatCurrency(dept.todayIncentive, settings.currencySymbol)}
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      <EmployeeFormModal
        open={addModalOpen}
        departments={departments}
        onTriggerFoodAnimation={onTriggerFoodAnimation}
        onTriggerActionEffect={onTriggerActionEffect}
        onClose={() => setAddModalOpen(false)}
        onSaved={handleEmployeeAdded}
      />
    </div>
  );
};
