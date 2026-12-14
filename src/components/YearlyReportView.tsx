import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, Search } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, ApiError } from '../lib/api';
import type { ActiveRoute, AppSettings, YearlyReportPayload } from '../types/app';
import {
  formatCurrency,
  getReportingYearForDate,
  getTodayIsoDate,
} from '../utils/attendanceLogic';
import { exportReportToPdf, exportToExcel } from '../utils/exporters';

interface YearlyReportViewProps {
  settings: AppSettings;
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const YearlyReportView: React.FC<YearlyReportViewProps> = ({
  settings,
  onNavigate,
  onNotify,
}) => {
  const defaultStartYear = getReportingYearForDate(
    getTodayIsoDate(),
    settings.reportingYearStartMonth,
  );
  const [startYear, setStartYear] = useState<number>(defaultStartYear);
  const [search, setSearch] = useState('');
  const [report, setReport] = useState<YearlyReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadYearly = useCallback(async (yr: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<YearlyReportPayload>(
        `/api/reports/yearly?startYear=${yr}`,
      );
      setReport(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load yearly report.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadYearly(startYear);
  }, [startYear, loadYearly]);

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

  const yearComparisonSeries = useMemo(() => {
    if (!report) return [];
    const curLabel = report.current.bounds.shortLabel;
    const prevLabel = report.previous.bounds.shortLabel;
    return report.current.monthlyBreakdown.map((m, idx) => {
      const prevM = report.previous.monthlyBreakdown[idx];
      return {
        month: m.monthName.slice(0, 3),
        [prevLabel]: prevM?.incentiveAmount ?? 0,
        [curLabel]: m.incentiveAmount,
      };
    });
  }, [report]);

  const handleExportPdf = () => {
    if (!report) return;
    const cur = report.current;
    exportReportToPdf({
      hotelName: settings.hotelName,
      reportTitle: `Yearly Attendance & Incentive Report (${cur.bounds.label})`,
      subtitle: 'Custom Hotel Reporting Year: November 1 to October 31',
      metaRows: [
        ['Reporting Year', cur.bounds.label],
        ['Total Employees', String(cur.totals.totalEmployees)],
        ['Total Present Days', String(cur.totals.presentDays)],
        [
          'Total Leave / Absent',
          `${cur.totals.leaveDays} / ${cur.totals.absentDays}`,
        ],
        [
          'Total Yearly Incentive',
          formatCurrency(cur.totals.totalIncentive, settings.currencySymbol),
        ],
      ],
      sections: [
        {
          title: 'Month-Wise Breakdown (November – October)',
          headers: ['Month', 'Present', 'Leave', 'Absent', 'Incentive'],
          rows: cur.monthlyBreakdown.map((m) => [
            m.fullLabel,
            m.presentDays,
            m.leaveDays,
            m.absentDays,
            formatCurrency(m.incentiveAmount, settings.currencySymbol),
          ]),
          foot: [
            [
              'TOTAL YEARLY',
              cur.totals.presentDays,
              cur.totals.leaveDays,
              cur.totals.absentDays,
              formatCurrency(cur.totals.totalIncentive, settings.currencySymbol),
            ],
          ],
        },
        {
          title: 'Department-Wise Yearly Summary',
          headers: ['Department', 'Staff', 'Present', 'Leave', 'Absent', 'Incentive'],
          rows: cur.departments.map((d) => [
            d.departmentName,
            d.totalEmployees,
            d.presentDays,
            d.leaveDays,
            d.absentDays,
            formatCurrency(d.incentiveAmount, settings.currencySymbol),
          ]),
        },
        {
          title: 'Employee-Wise Yearly Report',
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
      filename: `Hotel_Thavasi_Yearly_Report_${cur.bounds.startYear}_${cur.bounds.endYear}.pdf`,
    });
    onNotify('success', 'Yearly Nov–Oct report PDF downloaded.');
  };

  const handleExportExcel = () => {
    if (!report) return;
    const cur = report.current;
    exportToExcel(
      [
        {
          sheetName: 'Monthly Breakdown',
          rows: [
            ...cur.monthlyBreakdown.map((m) => ({
              Month: m.fullLabel,
              Present: m.presentDays,
              Leave: m.leaveDays,
              Absent: m.absentDays,
              Incentive: m.incentiveAmount,
            })),
            {
              Month: 'TOTAL YEARLY',
              Present: cur.totals.presentDays,
              Leave: cur.totals.leaveDays,
              Absent: cur.totals.absentDays,
              Incentive: cur.totals.totalIncentive,
            },
          ],
        },
        {
          sheetName: 'Department Summary',
          rows: cur.departments.map((d) => ({
            Department: d.departmentName,
            Staff: d.totalEmployees,
            Present: d.presentDays,
            Leave: d.leaveDays,
            Absent: d.absentDays,
            Incentive: d.incentiveAmount,
          })),
        },
        {
          sheetName: 'Employee Summary',
          rows: cur.employees.map((e) => ({
            'Employee ID': e.employeeCode,
            'Employee Name': e.name,
            Department: e.departmentName,
            Present: e.presentDays,
            Leave: e.leaveDays,
            Absent: e.absentDays,
            Incentive: e.incentiveAmount,
          })),
        },
      ],
      `Hotel_Thavasi_Yearly_Report_${cur.bounds.startYear}_${cur.bounds.endYear}.xlsx`,
    );
    onNotify('success', 'Yearly Nov–Oct report Excel downloaded.');
  };

  const availableYearChoices = useMemo(() => {
    const s = new Set<number>([
      defaultStartYear + 1,
      defaultStartYear,
      defaultStartYear - 1,
      defaultStartYear - 2,
      ...(report?.availableYears || []),
    ]);
    return Array.from(s).sort((a, b) => b - a);
  }, [defaultStartYear, report]);

  return (
    <div className="space-y-6 print-container">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B192C]">
            Yearly Attendance &amp; Incentive Report (November – October)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Reporting Year:{' '}
            <strong>
              {report?.current.bounds.label ||
                `November ${startYear} – October ${startYear + 1}`}
            </strong>{' '}
            · Compared with previous year{' '}
            {report?.previous.bounds.shortLabel || `${startYear - 1}–${startYear}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 no-print">
          <label
            htmlFor="yearly-selector"
            className="text-xs font-semibold text-slate-600"
          >
            Reporting Year
          </label>
          <select
            id="yearly-selector"
            value={startYear}
            onChange={(e) => setStartYear(Number(e.target.value))}
            className="px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg bg-white"
          >
            {availableYearChoices.map((y) => (
              <option key={y} value={y}>
                Nov {y} – Oct {y + 1}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={!report}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!report}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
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

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}

      {/* Yearly KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Staff Covered</p>
          <p className="font-mono-num text-2xl font-bold text-[#0B192C] mt-1">
            {loading ? '—' : report?.current.totals.totalEmployees ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-emerald-700 font-medium">Yearly Present</p>
          <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
            {loading ? '—' : report?.current.totals.presentDays ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Prev Year:{' '}
            <span className="font-mono-num">
              {report?.previous.totals.presentDays ?? 0}
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-amber-700 font-medium">Yearly Leave</p>
          <p className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
            {loading ? '—' : report?.current.totals.leaveDays ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Prev Year:{' '}
            <span className="font-mono-num">
              {report?.previous.totals.leaveDays ?? 0}
            </span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-red-700 font-medium">Yearly Absent</p>
          <p className="font-mono-num text-2xl font-bold text-red-700 mt-1">
            {loading ? '—' : report?.current.totals.absentDays ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Prev Year:{' '}
            <span className="font-mono-num">
              {report?.previous.totals.absentDays ?? 0}
            </span>
          </p>
        </div>
        <div className="bg-[#0B192C] text-white rounded-xl p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-300">Total Yearly Incentive</p>
          <p className="font-mono-num text-2xl font-bold mt-1">
            {loading
              ? '—'
              : formatCurrency(
                  report?.current.totals.totalIncentive ?? 0,
                  settings.currencySymbol,
                )}
          </p>
          <p className="text-[11px] text-slate-300 mt-1">
            Prev Year:{' '}
            <span className="font-mono-num">
              {formatCurrency(
                report?.previous.totals.totalIncentive ?? 0,
                settings.currencySymbol,
              )}
            </span>
          </p>
        </div>
      </div>

      {/* Yearly Charts */}
      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-sm font-bold text-[#0B192C] mb-4">
              12-Month Attendance Breakdown ({report.current.bounds.shortLabel})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.current.monthlyBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="shortLabel" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="presentDays" name="Present" fill="#16A34A" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="leaveDays" name="Leave" fill="#D97706" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="absentDays" name="Absent" fill="#DC2626" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="font-display text-sm font-bold text-[#0B192C] mb-4">
              Incentive Comparison ({report.previous.bounds.shortLabel} vs{' '}
              {report.current.bounds.shortLabel})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={yearComparisonSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val) =>
                      formatCurrency(Number(val) || 0, settings.currencySymbol)
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line
                    type="monotone"
                    dataKey={report.previous.bounds.shortLabel}
                    stroke="#94A3B8"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey={report.current.bounds.shortLabel}
                    stroke="#0B192C"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* 12-Month Breakdown Table (Nov - Oct) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Monthly Breakdown — {report?.current.bounds.label}
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-[#0B192C] text-white text-xs font-semibold">
                <th className="py-3 px-4">Month</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Leave</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-4 text-right">Incentive Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(report?.current.monthlyBreakdown || []).map((m) => (
                <tr key={m.key} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-[#0B192C]">
                    {m.fullLabel}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">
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
            {report && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B192C]">
                  <td className="py-3 px-4 text-xs">TOTAL REPORTING YEAR</td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-800">
                    {report.current.totals.presentDays}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-800">
                    {report.current.totals.leaveDays}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-red-800">
                    {report.current.totals.absentDays}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-base">
                    {formatCurrency(
                      report.current.totals.totalIncentive,
                      settings.currencySymbol,
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Department-Wise Yearly Summary */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Yearly Department-Wise Summary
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
                <th className="py-3 px-4 text-right">Yearly Incentive</th>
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
                    {d.presentDays}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-amber-700">
                    {d.leaveDays}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-red-700">
                    {d.absentDays}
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

      {/* Employee-Wise Yearly Report */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Employee-Wise Yearly Report ({filteredEmployees.length})
          </h2>
          <div className="relative w-full sm:w-72 no-print">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search yearly employee report"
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
                <th className="py-3 px-4 text-right">Yearly Incentive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No employee records available for this reporting year.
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
                            initialTab: 'yearly',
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
