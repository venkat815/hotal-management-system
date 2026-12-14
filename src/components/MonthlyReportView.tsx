import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, Search } from 'lucide-react';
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
import type { ActiveRoute, AppSettings, MonthlyReportPayload } from '../types/app';
import {
  formatCurrency,
  getTodayIsoDate,
  MONTH_NAMES,
  MONTH_SHORT_NAMES,
} from '../utils/attendanceLogic';
import { exportReportToPdf, exportToExcel } from '../utils/exporters';

interface MonthlyReportViewProps {
  settings: AppSettings;
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({
  settings,
  onNavigate,
  onNotify,
}) => {
  const today = getTodayIsoDate();
  const [todayY, todayM] = today.split('-').map(Number);

  const [month, setMonth] = useState<number>(todayM);
  const [year, setYear] = useState<number>(todayY);
  const [compareMonth, setCompareMonth] = useState<number>(
    todayM === 1 ? 12 : todayM - 1,
  );
  const [compareYear, setCompareYear] = useState<number>(
    todayM === 1 ? todayY - 1 : todayY,
  );
  const [search, setSearch] = useState('');

  const [report, setReport] = useState<MonthlyReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        year: String(year),
        month: String(month),
        compareYear: String(compareYear),
        compareMonth: String(compareMonth),
      });
      const data = await apiRequest<MonthlyReportPayload>(
        `/api/reports/monthly?${params.toString()}`,
      );
      setReport(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load monthly report.',
      );
    } finally {
      setLoading(false);
    }
  }, [year, month, compareYear, compareMonth]);

  useEffect(() => {
    loadMonthly();
  }, [loadMonthly]);

  const currentLabel = `${MONTH_NAMES[month - 1]} ${year}`;
  const compareLabel = `${MONTH_NAMES[compareMonth - 1]} ${compareYear}`;
  const currentShort = `${MONTH_SHORT_NAMES[month - 1]} ${year}`;
  const compareShort = `${MONTH_SHORT_NAMES[compareMonth - 1]} ${compareYear}`;

  const filteredEmployees = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    if (!q) return report.current.employees;
    return report.current.employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.departmentName.toLowerCase().includes(q),
    );
  }, [report, search]);

  const attendanceComparisonChart = useMemo(() => {
    if (!report) return [];
    return [
      {
        metric: 'Present',
        [compareShort]: report.comparison.totals.presentRecords,
        [currentShort]: report.current.totals.presentRecords,
      },
      {
        metric: 'Leave',
        [compareShort]: report.comparison.totals.leaveRecords,
        [currentShort]: report.current.totals.leaveRecords,
      },
      {
        metric: 'Absent',
        [compareShort]: report.comparison.totals.absentRecords,
        [currentShort]: report.current.totals.absentRecords,
      },
    ];
  }, [report, compareShort, currentShort]);

  const incentiveComparisonChart = useMemo(() => {
    if (!report) return [];
    const prevByDept = new Map(
      report.comparison.departments.map((d) => [d.departmentId, d.incentiveAmount]),
    );
    return report.current.departments.map((d) => ({
      department: d.departmentName,
      [compareShort]: prevByDept.get(d.departmentId) ?? 0,
      [currentShort]: d.incentiveAmount,
    }));
  }, [report, compareShort, currentShort]);

  const handleExportPdf = () => {
    if (!report) return;
    const cur = report.current;
    exportReportToPdf({
      hotelName: settings.hotelName,
      reportTitle: `Monthly Overall Attendance & Incentive Report — ${currentLabel}`,
      subtitle: `Comparison Reference: ${compareLabel}`,
      metaRows: [
        ['Selected Month', currentLabel],
        ['Total Employees', String(cur.totals.totalEmployees)],
        ['Present Records', String(cur.totals.presentRecords)],
        [
          'Leave / Absent Records',
          `${cur.totals.leaveRecords} / ${cur.totals.absentRecords}`,
        ],
        [
          'Total Monthly Incentive',
          formatCurrency(cur.totals.totalIncentive, settings.currencySymbol),
        ],
      ],
      sections: [
        {
          title: 'Department-Wise Monthly Summary',
          headers: ['Department', 'Staff', 'Present', 'Leave', 'Absent', 'Incentive'],
          rows: cur.departments.map((d) => [
            d.departmentName,
            d.totalEmployees,
            d.presentRecords,
            d.leaveRecords,
            d.absentRecords,
            formatCurrency(d.incentiveAmount, settings.currencySymbol),
          ]),
          foot: [
            [
              'TOTAL',
              cur.totals.totalEmployees,
              cur.totals.presentRecords,
              cur.totals.leaveRecords,
              cur.totals.absentRecords,
              formatCurrency(cur.totals.totalIncentive, settings.currencySymbol),
            ],
          ],
        },
        {
          title: 'Employee-Wise Monthly Summary',
          headers: ['Employee ID', 'Name', 'Department', 'Present', 'Leave', 'Absent', 'Incentive'],
          rows: cur.employees.map((e) => [
            e.employeeCode,
            e.name,
            e.departmentName,
            e.presentDays,
            e.leaveDays,
            e.absentDays,
            formatCurrency(e.incentiveAmount, settings.currencySymbol),
          ]),
        },
      ],
      filename: `Hotel_Thavasi_Monthly_Report_${year}_${String(month).padStart(2, '0')}.pdf`,
    });
    onNotify('success', 'Monthly overall report PDF downloaded.');
  };

  const handleExportExcel = () => {
    if (!report) return;
    const cur = report.current;
    exportToExcel(
      [
        {
          sheetName: 'Department Summary',
          rows: cur.departments.map((d) => ({
            Department: d.departmentName,
            Staff: d.totalEmployees,
            'Present Records': d.presentRecords,
            'Leave Records': d.leaveRecords,
            'Absent Records': d.absentRecords,
            'Monthly Incentive': d.incentiveAmount,
          })),
        },
        {
          sheetName: 'Employee Summary',
          rows: cur.employees.map((e) => ({
            'Employee ID': e.employeeCode,
            'Employee Name': e.name,
            Department: e.departmentName,
            'Present Days': e.presentDays,
            'Leave Days': e.leaveDays,
            'Absent Days': e.absentDays,
            'Monthly Incentive': e.incentiveAmount,
          })),
        },
      ],
      `Hotel_Thavasi_Monthly_Report_${year}_${String(month).padStart(2, '0')}.xlsx`,
    );
    onNotify('success', 'Monthly overall report Excel downloaded.');
  };

  const yearChoices = Array.from({ length: 7 }, (_, i) => todayY - 3 + i);

  return (
    <div className="space-y-6 print-container">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B192C]">
            Monthly Overall Attendance &amp; Incentive Report
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Viewing <strong>{currentLabel}</strong> compared against{' '}
            <strong>{compareLabel}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!report}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!report}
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
            <span>Print</span>
          </button>
        </div>
      </div>

      {/* Month + Comparison Month Controls */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-6 no-print">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Primary Month:</span>
          <select
            aria-label="Primary report month"
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
          >
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Primary report year"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg bg-white"
          >
            {yearChoices.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Compare With:</span>
          <select
            aria-label="Comparison month"
            value={compareMonth}
            onChange={(e) => setCompareMonth(Number(e.target.value))}
            className="px-3 py-1.5 text-sm border border-slate-200 rounded-lg bg-white"
          >
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Comparison year"
            value={compareYear}
            onChange={(e) => setCompareYear(Number(e.target.value))}
            className="px-3 py-1.5 text-sm font-mono-num border border-slate-200 rounded-lg bg-white"
          >
            {yearChoices.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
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

      {/* Monthly KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Employees</p>
          <p className="font-mono-num text-2xl font-bold text-[#0B192C] mt-1">
            {loading ? '—' : report?.current.totals.totalEmployees ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-emerald-700 font-medium">Present Records</p>
          <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
            {loading ? '—' : report?.current.totals.presentRecords ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {compareShort}:{' '}
            <span className="font-mono-num">
              {report?.comparison.totals.presentRecords ?? 0}
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-amber-700 font-medium">Leave Records</p>
          <p className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
            {loading ? '—' : report?.current.totals.leaveRecords ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {compareShort}:{' '}
            <span className="font-mono-num">
              {report?.comparison.totals.leaveRecords ?? 0}
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-red-700 font-medium">Absent Records</p>
          <p className="font-mono-num text-2xl font-bold text-red-700 mt-1">
            {loading ? '—' : report?.current.totals.absentRecords ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {compareShort}:{' '}
            <span className="font-mono-num">
              {report?.comparison.totals.absentRecords ?? 0}
            </span>
          </p>
        </div>
        <div className="bg-[#0B192C] text-white rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-300">Total Monthly Incentive</p>
          <p className="font-mono-num text-2xl font-bold mt-1">
            {loading
              ? '—'
              : formatCurrency(
                  report?.current.totals.totalIncentive ?? 0,
                  settings.currencySymbol,
                )}
          </p>
          <p className="text-[11px] text-slate-300 mt-1">
            {compareShort}:{' '}
            <span className="font-mono-num">
              {formatCurrency(
                report?.comparison.totals.totalIncentive ?? 0,
                settings.currencySymbol,
              )}
            </span>
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-sm font-bold text-[#0B192C] mb-4">
              Department-Wise Attendance ({currentShort})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.current.departments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="departmentName" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="presentRecords" name="Present" fill="#16A34A" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="leaveRecords" name="Leave" fill="#D97706" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="absentRecords" name="Absent" fill="#DC2626" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-sm font-bold text-[#0B192C] mb-4">
              Monthly Attendance Comparison ({compareShort} vs {currentShort})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={attendanceComparisonChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey={compareShort} fill="#94A3B8" radius={[3, 3, 0, 0]} />
                  <Bar dataKey={currentShort} fill="#0B192C" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 lg:col-span-2">
            <h2 className="font-display text-sm font-bold text-[#0B192C] mb-4">
              Department Incentive Comparison ({compareShort} vs {currentShort})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={incentiveComparisonChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="department" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) =>
                      formatCurrency(Number(val) || 0, settings.currencySymbol)
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey={compareShort} fill="#CBD5E1" radius={[3, 3, 0, 0]} />
                  <Bar dataKey={currentShort} fill="#0B192C" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Department-Wise Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Department-Wise Monthly Summary — {currentLabel}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Employees</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Leave</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-4 text-right">Monthly Incentive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(report?.current.departments || []).map((d) => (
                <tr key={d.departmentId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-[#0B192C]">
                    {d.departmentName}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num">
                    {d.totalEmployees}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">
                    {d.presentRecords}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">
                    {d.leaveRecords}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-red-700">
                    {d.absentRecords}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                    {formatCurrency(d.incentiveAmount, settings.currencySymbol)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee-Wise Monthly Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Employee-Wise Monthly Summary ({filteredEmployees.length})
          </h2>
          <div className="relative w-full sm:w-72 no-print">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search monthly employee report"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search employee or department..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B192C]"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Employee Name</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Leave</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-4 text-right">Monthly Incentive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    Loading monthly employee report...
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No employee data recorded for {currentLabel}.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => (
                  <tr key={emp.employeeId} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono-num text-xs font-semibold text-[#0B192C]">
                      {emp.employeeCode}
                    </td>
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({
                            page: 'employee-profile',
                            employeeId: emp.employeeId,
                            initialTab: 'monthly',
                          })
                        }
                        className="font-semibold text-[#0B192C] hover:underline text-left cursor-pointer"
                      >
                        {emp.name}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      {emp.departmentName}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">
                      {emp.presentDays}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">
                      {emp.leaveDays}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-red-700">
                      {emp.absentDays}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                      {formatCurrency(emp.incentiveAmount, settings.currencySymbol)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
