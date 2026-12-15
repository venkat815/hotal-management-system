import React, { useEffect, useState } from 'react';
import { Award, FileText, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ActiveRoute,
  AppSettings,
  DepartmentItem,
  EmployeeRow,
} from '../types/app';
import { formatCurrency } from '../utils/attendanceLogic';
import {
  detectActionEffectFromDepartment,
  type ActionEffectType,
  type EffectOrigin,
} from '../utils/effectAnimations';

interface IndividualReportsHubViewProps {
  mode: 'monthly' | 'yearly-statement';
  settings: AppSettings;
  departments: DepartmentItem[];
  onNavigate: (route: ActiveRoute) => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
}

export const IndividualReportsHubView: React.FC<IndividualReportsHubViewProps> = ({
  mode,
  settings,
  departments,
  onNavigate,
  onTriggerActionEffect,
}) => {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [search, setSearch] = useState('');
  const [deptId, setDeptId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (deptId) params.set('departmentId', deptId);
    if (search.trim()) params.set('search', search.trim());
    setLoading(true);
    apiRequest<{ employees: EmployeeRow[] }>(
      `/api/employees?${params.toString()}`,
    )
      .then((res) => {
        if (active) setEmployees(res.employees || []);
      })
      .catch(() => {
        if (active) setEmployees([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [deptId, search]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B192C]">
          {mode === 'yearly-statement'
            ? 'Employee Yearly Incentive Statements (Nov–Oct)'
            : 'Individual Employee Reports'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {mode === 'yearly-statement'
            ? 'Select any employee to open, print, or export their November 1 – October 31 Yearly Incentive Statement.'
            : 'Select any employee to view their attendance calendar, monthly report, and yearly incentive statement.'}
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search employees for report"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search employee by name, ID, or mobile..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0B192C]"
          />
        </div>
        <select
          aria-label="Filter by department"
          value={deptId}
          onChange={(e) => {
            const nextId = e.target.value;
            setDeptId(nextId);
            if (nextId) {
              const dept = departments.find((d) => String(d.id) === nextId);
              const effect =
                detectActionEffectFromDepartment(dept?.code) ||
                detectActionEffectFromDepartment(dept?.name);
              if (effect) onTriggerActionEffect?.(effect);
            }
          }}
          className="sm:w-52 px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
        >
          <option value="">All Departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Employee Name</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4 text-right">Present Days</th>
                <th className="py-3 px-4 text-right">Total Incentive</th>
                <th className="py-3 px-4 text-right">Open Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Loading employees...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No employees available. Add staff from Departments or All Employees.
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#0B192C]">
                      {emp.employeeCode}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#0B192C]">
                      {emp.name}
                      {emp.status === 'INACTIVE' && (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          (Archived)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{emp.departmentName}</td>
                    <td className="py-3 px-4 text-right font-mono-num text-emerald-700 font-medium">
                      {emp.totalPresentDays ?? 0}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#0B192C]">
                      {formatCurrency(
                        emp.totalIncentiveEarned ?? 0,
                        settings.currencySymbol,
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({
                              page: 'employee-profile',
                              employeeId: emp.id,
                              initialTab: 'monthly',
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0B192C] bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Monthly</span>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            onTriggerActionEffect?.('INCENTIVE', {
                              x: rect.left + rect.width / 2,
                              y: rect.top + rect.height / 2,
                            });
                            onNavigate({
                              page: 'employee-profile',
                              employeeId: emp.id,
                              initialTab: 'yearly',
                            });
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0B192C] rounded-md hover:bg-[#13294B] cursor-pointer"
                        >
                          <Award className="w-3.5 h-3.5" />
                          <span>Yearly Statement</span>
                        </button>
                      </div>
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
