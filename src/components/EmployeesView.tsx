import React, { useCallback, useEffect, useState } from 'react';
import {
  Archive,
  CalendarCheck,
  Edit3,
  Eye,
  RotateCcw,
  Search,
  UserPlus,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type {
  ActiveRoute,
  AppSettings,
  DepartmentItem,
  EmployeeRow,
} from '../types/app';
import { formatCurrency, formatDisplayDate } from '../utils/attendanceLogic';
import {
  detectActionEffectFromDepartment,
  type ActionEffectType,
  type EffectOrigin,
} from '../utils/effectAnimations';
import {
  detectFoodCategoryFromDepartment,
  type FoodAnimationCategory,
} from '../utils/shortcutsAndAnimations';
import { ConfirmDialog } from './ConfirmDialog';
import { EmployeeFormModal } from './EmployeeFormModal';

interface EmployeesViewProps {
  settings: AppSettings;
  departments: DepartmentItem[];
  fixedDepartment?: DepartmentItem;
  onNavigate: (route: ActiveRoute) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onTriggerFoodAnimation?: (category: FoodAnimationCategory) => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  settings,
  departments,
  fixedDepartment,
  onNavigate,
  onNotify,
  onTriggerFoodAnimation,
  onTriggerActionEffect,
}) => {
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [selectedDeptId, setSelectedDeptId] = useState<string>(
    fixedDepartment ? String(fixedDepartment.id) : '',
  );
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>(
    'ALL',
  );

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<EmployeeRow | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<EmployeeRow | null>(null);
  const [archiving, setArchiving] = useState(false);

  useEffect(() => {
    if (fixedDepartment) {
      setSelectedDeptId(String(fixedDepartment.id));
    } else {
      setSelectedDeptId('');
    }
  }, [fixedDepartment]);

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      const deptId = fixedDepartment ? String(fixedDepartment.id) : selectedDeptId;
      if (deptId) params.set('departmentId', deptId);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());

      const data = await apiRequest<{ employees: EmployeeRow[] }>(
        `/api/employees?${params.toString()}`,
      );
      setEmployees(data.employees || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load employees.');
    } finally {
      setLoading(false);
    }
  }, [fixedDepartment, selectedDeptId, statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEmployees();
    }, 120);
    return () => clearTimeout(timer);
  }, [loadEmployees]);

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      await apiRequest(`/api/employees/${archiveTarget.id}`, {
        method: 'DELETE',
      });
      onNotify(
        'success',
        `${archiveTarget.name} (${archiveTarget.employeeCode}) marked inactive. Historical attendance and incentives preserved.`,
      );
      setArchiveTarget(null);
      loadEmployees();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to archive employee.',
      );
    } finally {
      setArchiving(false);
    }
  };

  const handleReactivate = async (emp: EmployeeRow) => {
    try {
      await apiRequest(`/api/employees/${emp.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'ACTIVE' }),
      });
      onNotify('success', `${emp.name} (${emp.employeeCode}) restored to Active status.`);
      loadEmployees();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to reactivate employee.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B192C]">
            {fixedDepartment ? `${fixedDepartment.name} Department Staff` : 'All Employees'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {fixedDepartment
              ? `Manage employees assigned to ${fixedDepartment.name} or open daily attendance.`
              : 'Complete employee directory across all 7 Hotel Thavasi departments.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {fixedDepartment && (
            <button
              type="button"
              onClick={() =>
                onNavigate({
                  page: 'daily-attendance',
                  departmentId: fixedDepartment.id,
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <CalendarCheck className="w-4 h-4" />
              <span>Mark {fixedDepartment.name} Attendance</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setEditingEmp(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Add Employee</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <label htmlFor="employee-list-search" className="sr-only">
            Search employees
          </label>
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id="employee-list-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by employee name, ID, or mobile..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15 focus:border-[#0B192C]"
          />
        </div>

        {!fixedDepartment && (
          <div className="sm:w-52">
            <label htmlFor="filter-department" className="sr-only">
              Filter by department
            </label>
            <select
              id="filter-department"
              value={selectedDeptId}
              onChange={(e) => {
                const nextId = e.target.value;
                setSelectedDeptId(nextId);
                if (nextId) {
                  const dept = departments.find((d) => String(d.id) === nextId);
                  const cat =
                    detectFoodCategoryFromDepartment(dept?.code) ||
                    detectFoodCategoryFromDepartment(dept?.name);
                  if (cat) onTriggerFoodAnimation?.(cat);
                  const effect =
                    detectActionEffectFromDepartment(dept?.code) ||
                    detectActionEffectFromDepartment(dept?.name);
                  if (effect) onTriggerActionEffect?.(effect);
                }
              }}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0B192C]"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
          {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-[#0B192C] shadow-sm'
                  : 'text-slate-600 hover:text-[#0B192C]'
              }`}
            >
              {st === 'ALL' ? 'All' : st === 'ACTIVE' ? 'Active' : 'Inactive'}
            </button>
          ))}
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

      {/* Employees Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Employee ID</th>
                <th className="py-3 px-4">Employee Name</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Mobile Number</th>
                <th className="py-3 px-4">Joining Date</th>
                <th className="py-3 px-4 text-right">Total Incentive</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Loading employees...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center">
                    <p className="text-sm font-medium text-slate-700">
                      No employees found matching the current filters.
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Add a new employee to begin recording daily attendance and incentives.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEmp(null);
                        setModalOpen(true);
                      }}
                      className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add First Employee
                    </button>
                  </td>
                </tr>
              ) : (
                employees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-slate-50/80 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-num text-xs font-semibold text-[#0B192C] whitespace-nowrap">
                      {emp.employeeCode}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate({ page: 'employee-profile', employeeId: emp.id })
                        }
                        className="font-semibold text-[#0B192C] hover:underline text-left cursor-pointer"
                      >
                        {emp.name}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {emp.departmentName}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-slate-700 whitespace-nowrap">
                      {emp.mobile}
                    </td>
                    <td className="py-3 px-4 font-mono-num text-slate-600 whitespace-nowrap">
                      {formatDisplayDate(emp.joiningDate, settings.dateFormat)}
                    </td>
                    <td className="py-3 px-4 font-mono-num font-semibold text-[#0B192C] text-right whitespace-nowrap">
                      {formatCurrency(
                        emp.totalIncentiveEarned ?? 0,
                        settings.currencySymbol,
                      )}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          emp.status === 'ACTIVE'
                            ? 'text-emerald-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {emp.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate({
                              page: 'employee-profile',
                              employeeId: emp.id,
                            })
                          }
                          aria-label={`View profile for ${emp.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEmp(emp);
                            setModalOpen(true);
                          }}
                          aria-label={`Edit ${emp.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        {emp.status === 'ACTIVE' ? (
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(emp)}
                            aria-label={`Archive ${emp.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                          >
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archive</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleReactivate(emp)}
                            aria-label={`Restore ${emp.name}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 rounded-md cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restore</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <EmployeeFormModal
        open={modalOpen}
        departments={departments}
        defaultDepartmentId={fixedDepartment?.id}
        editingEmployee={editingEmp}
        onTriggerFoodAnimation={onTriggerFoodAnimation}
        onTriggerActionEffect={onTriggerActionEffect}
        onClose={() => {
          setModalOpen(false);
          setEditingEmp(null);
        }}
        onSaved={(emp, isEdit) => {
          onNotify(
            'success',
            isEdit
              ? `Updated ${emp.name} (${emp.employeeCode}).`
              : `Added ${emp.name} (${emp.employeeCode}) to ${emp.departmentName}.`,
          );
          loadEmployees();
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Employee?"
        description={
          archiveTarget
            ? `Are you sure you want to archive ${archiveTarget.name} (${archiveTarget.employeeCode})? Their status will change to Inactive, and all historical attendance and ₹${settings.dailyIncentiveAmount} daily incentive records will remain permanently preserved in reports.`
            : ''
        }
        confirmLabel="Archive Employee"
        busy={archiving}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
};
