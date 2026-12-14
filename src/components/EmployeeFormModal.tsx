import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { DepartmentItem, EmployeeRow } from '../types/app';
import { getTodayIsoDate } from '../utils/attendanceLogic';

interface EmployeeFormModalProps {
  open: boolean;
  departments: DepartmentItem[];
  defaultDepartmentId?: number;
  editingEmployee?: EmployeeRow | null;
  onClose: () => void;
  onSaved: (employee: EmployeeRow, isEdit: boolean) => void;
}

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({
  open,
  departments,
  defaultDepartmentId,
  editingEmployee,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [mobile, setMobile] = useState('');
  const [departmentId, setDepartmentId] = useState<number>(
    defaultDepartmentId || departments[0]?.id || 0,
  );
  const [joiningDate, setJoiningDate] = useState(getTodayIsoDate());
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingEmployee) {
      setName(editingEmployee.name);
      setMobile(editingEmployee.mobile);
      setDepartmentId(editingEmployee.departmentId);
      setJoiningDate(editingEmployee.joiningDate);
      setAddress(editingEmployee.address || '');
      setStatus(editingEmployee.status);
    } else {
      setName('');
      setMobile('');
      setDepartmentId(defaultDepartmentId || departments[0]?.id || 0);
      setJoiningDate(getTodayIsoDate());
      setAddress('');
      setStatus('ACTIVE');
    }
  }, [open, editingEmployee, defaultDepartmentId, departments]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError('Employee name must be at least 2 characters.');
      return;
    }
    if (!/^[0-9+\-\s]{7,18}$/.test(mobile.trim())) {
      setError('Please enter a valid mobile number (7–18 digits).');
      return;
    }
    if (!departmentId) {
      setError('Please select a department.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        name: name.trim(),
        mobile: mobile.trim(),
        departmentId,
        joiningDate,
        address: address.trim(),
        status,
      };
      if (editingEmployee) {
        const res = await apiRequest<{ employee: EmployeeRow }>(
          `/api/employees/${editingEmployee.id}`,
          {
            method: 'PUT',
            body: JSON.stringify(payload),
          },
        );
        onSaved(res.employee, true);
      } else {
        const res = await apiRequest<{ employee: EmployeeRow }>('/api/employees', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        onSaved(res.employee, false);
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save employee.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="employee-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#0B192C] text-white">
          <div>
            <h3 id="employee-modal-title" className="font-display text-base font-bold">
              {editingEmployee ? 'Edit Employee Details' : 'Add New Employee'}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              {editingEmployee
                ? `Employee ID: ${editingEmployee.employeeCode}`
                : 'A unique Employee ID will be generated automatically.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close employee modal"
            className="text-slate-300 hover:text-white p-1 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label
                htmlFor="emp-name"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Employee Name *
              </label>
              <input
                id="emp-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Karthik Sundaram"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
              />
            </div>

            <div>
              <label
                htmlFor="emp-mobile"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Mobile Number *
              </label>
              <input
                id="emp-mobile"
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="e.g. 9842100123"
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
              />
            </div>

            <div>
              <label
                htmlFor="emp-dept"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Department *
              </label>
              <select
                id="emp-dept"
                required
                value={departmentId}
                onChange={(e) => setDepartmentId(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="emp-joining"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Joining Date *
              </label>
              <input
                id="emp-joining"
                type="date"
                required
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
              />
            </div>

            <div>
              <label
                htmlFor="emp-status"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Employment Status
              </label>
              <select
                id="emp-status"
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE')
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive (Archived)</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="emp-address"
                className="block text-sm font-medium text-slate-700 mb-1"
              >
                Address (Optional)
              </label>
              <textarea
                id="emp-address"
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Street, town, or residential contact address"
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Saving...'
                : editingEmployee
                  ? 'Update Employee'
                  : 'Save Employee'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
