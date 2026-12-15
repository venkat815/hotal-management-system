import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CheckCheck,
  Save,
  Search,
  UserPlus,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import {
  registerSaveHandler,
  type SaveHandlerResult,
} from '../lib/saveRegistry';
import type {
  ActiveRoute,
  AppSettings,
  AttendanceSheetPayload,
  AttendanceSheetRow,
  DepartmentItem,
} from '../types/app';
import {
  formatCurrency,
  formatDisplayDate,
  getTodayIsoDate,
  type AttendanceStatus,
} from '../utils/attendanceLogic';
import {
  detectActionEffectFromDepartment,
  type ActionEffectType,
  type EffectOrigin,
} from '../utils/effectAnimations';
import {
  detectFoodCategoryFromDepartment,
  type FoodAnimationCategory,
} from '../utils/shortcutsAndAnimations';

interface DailyAttendanceViewProps {
  settings: AppSettings;
  departments: DepartmentItem[];
  fixedDepartment?: DepartmentItem;
  initialDepartmentId?: number;
  initialDate?: string;
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onRequestAddEmployee?: () => void;
  onTriggerFoodAnimation?: (category: FoodAnimationCategory) => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
  refreshSignal?: number;
}

export const DailyAttendanceView: React.FC<DailyAttendanceViewProps> = ({
  settings,
  departments,
  fixedDepartment,
  initialDepartmentId,
  initialDate,
  onNavigate,
  onNotify,
  onRequestAddEmployee,
  onTriggerFoodAnimation,
  onTriggerActionEffect,
  refreshSignal = 0,
}) => {
  const [selectedDate, setSelectedDate] = useState<string>(
    initialDate || getTodayIsoDate(),
  );
  const [selectedDeptId, setSelectedDeptId] = useState<number | 'ALL'>(
    fixedDepartment
      ? fixedDepartment.id
      : initialDepartmentId ?? (departments[0]?.id || 'ALL'),
  );
  const [search, setSearch] = useState('');

  const [sheet, setSheet] = useState<AttendanceSheetPayload | null>(null);
  const [draftStatuses, setDraftStatuses] = useState<
    Record<number, AttendanceStatus | null>
  >({});
  const [draftNotes, setDraftNotes] = useState<Record<number, string>>({});
  const [dirty, setDirty] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (fixedDepartment) {
      setSelectedDeptId(fixedDepartment.id);
    }
  }, [fixedDepartment]);

  const loadSheet = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ date: selectedDate });
      const activeDeptId = fixedDepartment ? fixedDepartment.id : selectedDeptId;
      if (activeDeptId !== 'ALL') {
        params.set('departmentId', String(activeDeptId));
      }
      const data = await apiRequest<AttendanceSheetPayload>(
        `/api/attendance?${params.toString()}`,
      );
      setSheet(data);
      const nextStatuses: Record<number, AttendanceStatus | null> = {};
      const nextNotes: Record<number, string> = {};
      for (const row of data.rows) {
        nextStatuses[row.employeeId] = row.status;
        nextNotes[row.employeeId] = row.notes || '';
      }
      setDraftStatuses(nextStatuses);
      setDraftNotes(nextNotes);
      setDirty(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load attendance sheet.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedDate, selectedDeptId, fixedDepartment]);

  useEffect(() => {
    loadSheet();
  }, [loadSheet, refreshSignal]);

  const filteredRows = useMemo(() => {
    if (!sheet) return [];
    const q = search.trim().toLowerCase();
    if (!q) return sheet.rows;
    return sheet.rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.employeeCode.toLowerCase().includes(q) ||
        r.mobile.toLowerCase().includes(q) ||
        r.departmentName.toLowerCase().includes(q),
    );
  }, [sheet, search]);

  const dailyRate = sheet?.dailyIncentiveAmount ?? settings.dailyIncentiveAmount;

  const getEffectiveIncentive = (row: AttendanceSheetRow): number => {
    const st = draftStatuses[row.employeeId];
    if (st !== 'PRESENT') return 0;
    if (row.status === 'PRESENT' && row.rateApplied !== null) {
      return row.rateApplied;
    }
    return dailyRate;
  };

  const liveCounts = useMemo(() => {
    const rows = sheet?.rows || [];
    let present = 0;
    let leave = 0;
    let absent = 0;
    let unmarked = 0;
    let incentive = 0;
    for (const r of rows) {
      const st = draftStatuses[r.employeeId];
      if (st === 'PRESENT') {
        present += 1;
        incentive += getEffectiveIncentive(r);
      } else if (st === 'LEAVE') {
        leave += 1;
      } else if (st === 'ABSENT') {
        absent += 1;
      } else {
        unmarked += 1;
      }
    }
    return { total: rows.length, present, leave, absent, unmarked, incentive };
  }, [sheet, draftStatuses, dailyRate]);

  const handleMarkAllPresent = () => {
    if (!sheet || sheet.rows.length === 0) return;
    setDraftStatuses((prev) => {
      const updated = { ...prev };
      for (const row of filteredRows) {
        if (row.employeeStatus === 'ACTIVE') {
          updated[row.employeeId] = 'PRESENT';
        }
      }
      return updated;
    });
    setDirty(true);
    onNotify(
      'success',
      `Marked all active displayed staff as PRESENT. Adjust any Leave/Absent entries, then click Save Attendance.`,
    );
  };

  const handleStatusChange = (employeeId: number, status: AttendanceStatus) => {
    setDraftStatuses((prev) => ({ ...prev, [employeeId]: status }));
    setDirty(true);
  };

  const performSaveAttendance = useCallback(
    async (options?: {
      fromShortcut?: boolean;
    }): Promise<SaveHandlerResult> => {
      if (!sheet) return { status: 'skipped' };
      const recordsToSave = sheet.rows
        .filter((r) => {
          const st = draftStatuses[r.employeeId];
          return st === 'PRESENT' || st === 'LEAVE' || st === 'ABSENT';
        })
        .map((r) => ({
          employeeId: r.employeeId,
          status: draftStatuses[r.employeeId] as AttendanceStatus,
          notes: draftNotes[r.employeeId] || '',
        }));

      if (recordsToSave.length === 0) {
        if (options?.fromShortcut) {
          return { status: 'skipped' };
        }
        onNotify(
          'error',
          'Please mark at least one employee as Present, Leave, or Absent before saving.',
        );
        return {
          status: 'error',
          message:
            'Please mark at least one employee as Present, Leave, or Absent before saving.',
        };
      }

      if (options?.fromShortcut && !dirty) {
        return { status: 'skipped' };
      }

      setSaving(true);
      setError(null);
      try {
        const res = await apiRequest<{
          savedCount: number;
          totalIncentive: number;
        }>('/api/attendance/save', {
          method: 'POST',
          body: JSON.stringify({
            date: selectedDate,
            records: recordsToSave,
          }),
        });
        if (!options?.fromShortcut) {
          onNotify(
            'success',
            `Saved attendance for ${res.savedCount} employee(s) on ${formatDisplayDate(selectedDate, settings.dateFormat)} · Total Incentive: ${formatCurrency(res.totalIncentive, settings.currencySymbol)}.`,
          );
        }
        await loadSheet();
        return { status: 'saved' };
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : 'Failed to save attendance.';
        setError(msg);
        if (!options?.fromShortcut) {
          onNotify('error', msg);
        }
        return { status: 'error', message: msg };
      } finally {
        setSaving(false);
      }
    },
    [
      sheet,
      draftStatuses,
      draftNotes,
      dirty,
      selectedDate,
      settings.dateFormat,
      settings.currencySymbol,
      onNotify,
      loadSheet,
    ],
  );

  useEffect(() => {
    return registerSaveHandler(
      'daily-attendance-view',
      () => performSaveAttendance({ fromShortcut: true }),
      50,
    );
  }, [performSaveAttendance]);

  const handleSaveAttendance = async () => {
    await performSaveAttendance({ fromShortcut: false });
  };

  return (
    <div className="space-y-5">
      {!fixedDepartment && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B192C]">
              Daily Attendance &amp; {settings.currencySymbol}
              {dailyRate} Incentive Marking
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Select a date and department, click Mark All Present, adjust Leave or
              Absent entries, and save to automatically calculate daily incentives.
            </p>
          </div>
        </div>
      )}

      {/* Department Selector Tabs (when not inside a fixed department page) */}
      {!fixedDepartment && (
        <div
          role="tablist"
          aria-label="Department filter"
          className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-slate-200 rounded-xl"
        >
          <button
            type="button"
            role="tab"
            aria-selected={selectedDeptId === 'ALL'}
            onClick={() => setSelectedDeptId('ALL')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              selectedDeptId === 'ALL'
                ? 'bg-[#0B192C] text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            All Departments
          </button>
          {departments.map((dept) => (
            <button
              key={dept.id}
              type="button"
              role="tab"
              aria-selected={selectedDeptId === dept.id}
              onClick={() => {
                setSelectedDeptId(dept.id);
                const cat =
                  detectFoodCategoryFromDepartment(dept.code) ||
                  detectFoodCategoryFromDepartment(dept.name);
                if (cat) onTriggerFoodAnimation?.(cat);
                const effect =
                  detectActionEffectFromDepartment(dept.code) ||
                  detectActionEffectFromDepartment(dept.name);
                if (effect) onTriggerActionEffect?.(effect);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                selectedDeptId === dept.id
                  ? 'bg-[#0B192C] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {dept.name}
            </button>
          ))}
        </div>
      )}

      {/* Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 shrink-0">
            <CalendarDays className="w-4 h-4 text-slate-500" />
            <label htmlFor="attendance-date-input" className="text-xs font-medium text-slate-600">
              Date
            </label>
            <input
              id="attendance-date-input"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="text-sm font-mono-num font-semibold text-[#0B192C] bg-transparent focus:outline-none"
            />
          </div>

          <div className="relative flex-1 max-w-sm">
            <label htmlFor="attendance-search-input" className="sr-only">
              Search employee by name or ID
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="attendance-search-input"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee name or ID..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15 focus:border-[#0B192C]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleMarkAllPresent}
            disabled={loading || filteredRows.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg hover:bg-emerald-100 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Present</span>
          </button>

          <button
            type="button"
            onClick={handleSaveAttendance}
            disabled={saving || loading || (sheet?.rows.length ?? 0) === 0}
            title="Save Attendance (Ctrl+S)"
            className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Attendance'}</span>
          </button>
        </div>
      </div>

      {/* Live Attendance Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="text-slate-600">
            Staff Listed:{' '}
            <strong className="font-mono-num text-[#0B192C]">{liveCounts.total}</strong>
          </span>
          <span className="text-emerald-700 font-medium">
            Present:{' '}
            <strong className="font-mono-num">{liveCounts.present}</strong>
          </span>
          <span className="text-amber-700 font-medium">
            Leave: <strong className="font-mono-num">{liveCounts.leave}</strong>
          </span>
          <span className="text-red-700 font-medium">
            Absent: <strong className="font-mono-num">{liveCounts.absent}</strong>
          </span>
          {liveCounts.unmarked > 0 && (
            <span className="text-slate-500">
              Unmarked:{' '}
              <strong className="font-mono-num">{liveCounts.unmarked}</strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-4">
          {dirty && (
            <span className="text-amber-700 font-semibold">
              Unsaved changes — click Save Attendance
            </span>
          )}
          <span className="text-slate-600">
            Daily Incentive Total:{' '}
            <strong className="font-mono-num text-sm text-[#0B192C]">
              {formatCurrency(liveCounts.incentive, settings.currencySymbol)}
            </strong>
          </span>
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

      {/* Attendance Marking Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Employee Name</th>
                {!fixedDepartment && <th className="py-3 px-4">Department</th>}
                <th className="py-3 px-4">Attendance Status</th>
                <th className="py-3 px-4 text-right">Daily Incentive</th>
                <th className="py-3 px-4">Remarks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td
                    colSpan={fixedDepartment ? 5 : 6}
                    className="py-10 text-center text-slate-500"
                  >
                    Loading attendance register...
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={fixedDepartment ? 5 : 6}
                    className="py-12 text-center"
                  >
                    <p className="text-sm font-medium text-slate-700">
                      No active employees found in this department.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Add employees first to record attendance and daily incentives.
                    </p>
                    {onRequestAddEmployee && (
                      <button
                        type="button"
                        onClick={onRequestAddEmployee}
                        className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        Add Employee
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const currentStatus = draftStatuses[row.employeeId];
                  const incentive = getEffectiveIncentive(row);

                  return (
                    <tr
                      key={row.employeeId}
                      className="hover:bg-slate-50/70 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#0B192C] whitespace-nowrap">
                        {row.employeeCode}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({
                              page: 'employee-profile',
                              employeeId: row.employeeId,
                            })
                          }
                          className="font-semibold text-[#0B192C] hover:underline text-left cursor-pointer"
                        >
                          {row.name}
                        </button>
                        {row.employeeStatus === 'INACTIVE' && (
                          <span className="ml-2 text-xs text-slate-500">
                            (Archived)
                          </span>
                        )}
                      </td>
                      {!fixedDepartment && (
                        <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                          {row.departmentName}
                        </td>
                      )}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div
                          role="group"
                          aria-label={`Attendance status for ${row.name}`}
                          className="inline-flex items-center gap-1.5"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              handleStatusChange(row.employeeId, 'PRESENT')
                            }
                            aria-pressed={currentStatus === 'PRESENT'}
                            aria-label={`Mark ${row.name} Present`}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                              currentStatus === 'PRESENT'
                                ? 'bg-emerald-600 text-white border-emerald-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700'
                            }`}
                          >
                            Present
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleStatusChange(row.employeeId, 'LEAVE')
                            }
                            aria-pressed={currentStatus === 'LEAVE'}
                            aria-label={`Mark ${row.name} Leave`}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                              currentStatus === 'LEAVE'
                                ? 'bg-amber-500 text-white border-amber-600'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-amber-500 hover:text-amber-700'
                            }`}
                          >
                            Leave
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleStatusChange(row.employeeId, 'ABSENT')
                            }
                            aria-pressed={currentStatus === 'ABSENT'}
                            aria-label={`Mark ${row.name} Absent`}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                              currentStatus === 'ABSENT'
                                ? 'bg-red-600 text-white border-red-700'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-red-500 hover:text-red-700'
                            }`}
                          >
                            Absent
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                        <span
                          className={
                            incentive > 0 ? 'text-emerald-700' : 'text-slate-400'
                          }
                        >
                          {formatCurrency(incentive, settings.currencySymbol)}
                        </span>
                      </td>
                      <td className="py-3 px-4 min-w-[160px]">
                        <input
                          type="text"
                          aria-label={`Remarks for ${row.name}`}
                          value={draftNotes[row.employeeId] || ''}
                          onChange={(e) => {
                            setDraftNotes((prev) => ({
                              ...prev,
                              [row.employeeId]: e.target.value,
                            }));
                            setDirty(true);
                          }}
                          placeholder="Optional note"
                          className="w-full px-2.5 py-1 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#0B192C]"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
