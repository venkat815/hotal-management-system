import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  Download,
  FileSpreadsheet,
  Printer,
  Search,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { ActiveRoute, AppSettings, DailyReportPayload } from '../types/app';
import {
  formatCurrency,
  formatDisplayDate,
  getTodayIsoDate,
} from '../utils/attendanceLogic';
import { exportReportToPdf, exportToExcel } from '../utils/exporters';

interface DailyReportViewProps {
  settings: AppSettings;
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  settings,
  onNavigate,
  onNotify,
}) => {
  const [date, setDate] = useState<string>(getTodayIsoDate());
  const [search, setSearch] = useState('');
  const [report, setReport] = useState<DailyReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (dateStr: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<DailyReportPayload>(
        `/api/reports/daily?date=${encodeURIComponent(dateStr)}`,
      );
      setReport(data);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load daily report.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadReport(date);
  }, [date, loadReport]);

  const filteredEmployees = useMemo(() => {
    if (!report) return [];
    const q = search.trim().toLowerCase();
    if (!q) return report.employees;
    return report.employees.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.employeeCode.toLowerCase().includes(q) ||
        e.departmentName.toLowerCase().includes(q) ||
        e.mobile.toLowerCase().includes(q),
    );
  }, [report, search]);

  const handleExportPdf = () => {
    if (!report) return;
    const formattedDate = formatDisplayDate(report.date, settings.dateFormat);
    exportReportToPdf({
      hotelName: settings.hotelName,
      reportTitle: `Daily Overall Attendance Report — ${formattedDate}`,
      subtitle: 'All 7 Departments & Complete Staff Attendance Sheet',
      metaRows: [
        ['Report Date', formattedDate],
        ['Total Employees', String(report.totals.totalEmployees)],
        ['Total Present', String(report.totals.present)],
        ['Total Leave / Absent', `${report.totals.leave} / ${report.totals.absent}`],
        [
          'Total Daily Incentive',
          formatCurrency(report.totals.totalIncentive, settings.currencySymbol),
        ],
      ],
      sections: [
        {
          title: 'Department-Wise Summary',
          headers: ['Department', 'Total', 'Present', 'Leave', 'Absent', 'Incentive'],
          rows: report.departments.map((d) => [
            d.departmentName,
            d.totalEmployees,
            d.present,
            d.leave,
            d.absent,
            formatCurrency(d.incentiveAmount, settings.currencySymbol),
          ]),
          foot: [
            [
              'TOTAL',
              report.totals.totalEmployees,
              report.totals.present,
              report.totals.leave,
              report.totals.absent,
              formatCurrency(report.totals.totalIncentive, settings.currencySymbol),
            ],
          ],
        },
        {
          title: 'Employee-Wise Attendance Register',
          headers: ['Employee ID', 'Name', 'Department', 'Status', 'Incentive'],
          rows: report.employees.map((e) => [
            e.employeeCode,
            e.name,
            e.departmentName,
            e.attendanceStatus,
            formatCurrency(e.incentiveAmount, settings.currencySymbol),
          ]),
        },
      ],
      filename: `Hotel_Thavasi_Daily_Report_${report.date}.pdf`,
    });
    onNotify('success', 'Daily overall report PDF downloaded.');
  };

  const handleExportExcel = () => {
    if (!report) return;
    exportToExcel(
      [
        {
          sheetName: 'Department Summary',
          rows: [
            ...report.departments.map((d) => ({
              Department: d.departmentName,
              Total: d.totalEmployees,
              Present: d.present,
              Leave: d.leave,
              Absent: d.absent,
              Unmarked: d.unmarked,
              Incentive: d.incentiveAmount,
            })),
            {
              Department: 'TOTAL',
              Total: report.totals.totalEmployees,
              Present: report.totals.present,
              Leave: report.totals.leave,
              Absent: report.totals.absent,
              Unmarked: report.totals.unmarked,
              Incentive: report.totals.totalIncentive,
            },
          ],
        },
        {
          sheetName: 'Employee Attendance',
          rows: report.employees.map((e) => ({
            Date: report.date,
            'Employee ID': e.employeeCode,
            'Employee Name': e.name,
            Department: e.departmentName,
            Mobile: e.mobile,
            Status: e.attendanceStatus,
            Incentive: e.incentiveAmount,
            Notes: e.notes,
          })),
        },
      ],
      `Hotel_Thavasi_Daily_Report_${report.date}.xlsx`,
    );
    onNotify('success', 'Daily overall report Excel downloaded.');
  };

  return (
    <div className="space-y-6 print-container">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B192C]">
            Daily Overall Attendance Report
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Consolidated attendance and daily incentive breakdown across all 7
            departments for{' '}
            <strong>{formatDisplayDate(date, settings.dateFormat)}</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 no-print">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2">
            <CalendarDays className="w-4 h-4 text-slate-500" />
            <label htmlFor="daily-report-date" className="sr-only">
              Select Report Date
            </label>
            <input
              id="daily-report-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="text-sm font-mono-num text-[#0B192C] focus:outline-none"
            />
          </div>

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

      {/* Totals KPI Row */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Total Employees</p>
          <p className="font-mono-num text-2xl font-bold text-[#0B192C] mt-1">
            {loading ? '—' : report?.totals.totalEmployees ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-emerald-700 font-medium">Total Present</p>
          <p className="font-mono-num text-2xl font-bold text-emerald-700 mt-1">
            {loading ? '—' : report?.totals.present ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-amber-700 font-medium">Total Leave</p>
          <p className="font-mono-num text-2xl font-bold text-amber-700 mt-1">
            {loading ? '—' : report?.totals.leave ?? 0}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-red-700 font-medium">Total Absent</p>
          <p className="font-mono-num text-2xl font-bold text-red-700 mt-1">
            {loading ? '—' : report?.totals.absent ?? 0}
          </p>
        </div>
        <div className="bg-[#0B192C] text-white rounded-xl p-4 col-span-2 md:col-span-1">
          <p className="text-xs text-slate-300">Daily Incentive</p>
          <p className="font-mono-num text-2xl font-bold mt-1">
            {loading
              ? '—'
              : formatCurrency(
                  report?.totals.totalIncentive ?? 0,
                  settings.currencySymbol,
                )}
          </p>
        </div>
      </div>

      {/* Department-Wise Summary Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Department-Wise Attendance Summary
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-right">Present</th>
                <th className="py-3 px-4 text-right">Leave</th>
                <th className="py-3 px-4 text-right">Absent</th>
                <th className="py-3 px-4 text-right">Unmarked</th>
                <th className="py-3 px-4 text-right">Daily Incentive</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(report?.departments || []).map((d) => (
                <tr key={d.departmentId} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-semibold text-[#0B192C]">
                    {d.departmentName}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num">
                    {d.totalEmployees}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-emerald-700 font-semibold">
                    {d.present}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-amber-700 font-semibold">
                    {d.leave}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-red-700 font-semibold">
                    {d.absent}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num text-slate-500">
                    {d.unmarked}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                    {formatCurrency(d.incentiveAmount, settings.currencySymbol)}
                  </td>
                </tr>
              ))}
            </tbody>
            {report && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold text-[#0B192C]">
                  <td className="py-3 px-4 text-xs">ALL DEPARTMENTS TOTAL</td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {report.totals.totalEmployees}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-emerald-800">
                    {report.totals.present}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-amber-800">
                    {report.totals.leave}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num text-red-800">
                    {report.totals.absent}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {report.totals.unmarked}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-num">
                    {formatCurrency(
                      report.totals.totalIncentive,
                      settings.currencySymbol,
                    )}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* Employee-Wise Complete List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Complete Employee Attendance List ({filteredEmployees.length})
          </h2>
          <div className="relative w-full sm:w-72 no-print">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Filter daily employee list"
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
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Incentive</th>
                <th className="py-3 px-4">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Loading employee records...
                  </td>
                </tr>
              ) : filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No employee records found for this date.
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
                    <td className="py-2.5 px-4">
                      <span
                        className={`text-xs font-semibold ${
                          emp.attendanceStatus === 'PRESENT'
                            ? 'text-emerald-700'
                            : emp.attendanceStatus === 'LEAVE'
                              ? 'text-amber-700'
                              : emp.attendanceStatus === 'ABSENT'
                                ? 'text-red-700'
                                : 'text-slate-400'
                        }`}
                      >
                        {emp.attendanceStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                      {formatCurrency(emp.incentiveAmount, settings.currencySymbol)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-500">
                      {emp.notes || '—'}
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
