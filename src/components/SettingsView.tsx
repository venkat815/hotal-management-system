import React, { useEffect, useState } from 'react';
import { KeyRound, Save, ShieldPlus, Upload } from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import type { AdminUser, AppSettings, DepartmentItem } from '../types/app';
import { MONTH_NAMES } from '../utils/attendanceLogic';

interface SettingsViewProps {
  user: AdminUser;
  settings: AppSettings;
  departments: DepartmentItem[];
  onUpdated: (nextSettings: AppSettings, nextDepartments: DepartmentItem[]) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

interface AdminRow {
  id: number;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
}

const DEFAULT_LOGO = '/src/assets/images/hotel_thavasi_emblem_1797277740510.jpg';

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  settings,
  departments,
  onUpdated,
  onNotify,
}) => {
  const [hotelName, setHotelName] = useState(settings.hotelName);
  const [hotelLogo, setHotelLogo] = useState(settings.hotelLogo);
  const [dailyIncentiveAmount, setDailyIncentiveAmount] = useState(
    settings.dailyIncentiveAmount,
  );
  const [startMonth, setStartMonth] = useState(settings.reportingYearStartMonth);
  const [endMonth, setEndMonth] = useState(settings.reportingYearEndMonth);
  const [dateFormat, setDateFormat] = useState(settings.dateFormat);
  const [currencySymbol, setCurrencySymbol] = useState(settings.currencySymbol);
  const [deptEdits, setDeptEdits] = useState<Array<{ id: number; name: string }>>(
    departments.map((d) => ({ id: d.id, name: d.name })),
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Security & Admin management
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [addingAdmin, setAddingAdmin] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  useEffect(() => {
    setHotelName(settings.hotelName);
    setHotelLogo(settings.hotelLogo);
    setDailyIncentiveAmount(settings.dailyIncentiveAmount);
    setStartMonth(settings.reportingYearStartMonth);
    setEndMonth(settings.reportingYearEndMonth);
    setDateFormat(settings.dateFormat);
    setCurrencySymbol(settings.currencySymbol);
    setDeptEdits(departments.map((d) => ({ id: d.id, name: d.name })));
  }, [settings, departments]);

  useEffect(() => {
    apiRequest<{ admins: AdminRow[] }>('/api/admins')
      .then((res) => setAdmins(res.admins || []))
      .catch(() => setAdmins([]));
  }, []);

  const handleStartMonthChange = (m: number) => {
    setStartMonth(m);
    const derivedEnd = m === 1 ? 12 : m - 1;
    setEndMonth(derivedEnd);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      onNotify('error', 'Please upload a PNG, JPEG, or WebP logo image.');
      return;
    }
    if (file.size > 1024 * 1024) {
      onNotify('error', 'Logo file size must be under 1 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setHotelLogo(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await apiRequest<{
        settings: AppSettings;
        departments: DepartmentItem[];
      }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          hotelName,
          hotelLogo,
          dailyIncentiveAmount,
          reportingYearStartMonth: startMonth,
          reportingYearEndMonth: endMonth,
          dateFormat,
          currencySymbol,
          departments: deptEdits,
        }),
      });
      onUpdated(res.settings, res.departments);
      onNotify(
        'success',
        'Hotel settings and department names saved. Historical incentive records retain their original rates.',
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to save settings.',
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      onNotify('error', 'New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      onNotify('error', 'New passwords do not match.');
      return;
    }
    setChangingPassword(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      onNotify('success', 'Administrator password updated successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to change password.',
      );
    } finally {
      setChangingPassword(false);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingAdmin(true);
    try {
      const res = await apiRequest<{ admin: AdminRow }>('/api/admins', {
        method: 'POST',
        body: JSON.stringify({
          name: newAdminName,
          email: newAdminEmail,
          password: newAdminPassword || undefined,
        }),
      });
      setAdmins((prev) => [...prev, res.admin]);
      setNewAdminName('');
      setNewAdminEmail('');
      setNewAdminPassword('');
      onNotify('success', `Authorized administrator ${res.admin.email}.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to authorize administrator.',
      );
    } finally {
      setAddingAdmin(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B192C]">
          Application Settings
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure hotel branding, daily attendance incentive rate, department
          names, reporting year cycle, and authorized administrators.
        </p>
      </div>

      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Hotel Profile &amp; Incentive Configuration
          </h2>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label
              htmlFor="set-hotel-name"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Hotel Name
            </label>
            <input
              id="set-hotel-name"
              type="text"
              required
              value={hotelName}
              onChange={(e) => setHotelName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B192C]"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700 mb-1.5">
              Hotel Logo
            </span>
            <div className="flex items-center gap-4">
              <img
                src={hotelLogo}
                alt="Hotel Logo Preview"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg object-cover border border-slate-200 bg-[#0B192C]"
              />
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Logo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogoUpload}
                  className="hidden"
                />
              </label>
              {hotelLogo !== DEFAULT_LOGO && (
                <button
                  type="button"
                  onClick={() => setHotelLogo(DEFAULT_LOGO)}
                  className="text-xs text-slate-600 hover:underline cursor-pointer"
                >
                  Reset Crest
                </button>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor="set-incentive-rate"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Daily Attendance Incentive Amount ({currencySymbol})
            </label>
            <input
              id="set-incentive-rate"
              type="number"
              min={0}
              max={10000}
              required
              value={dailyIncentiveAmount}
              onChange={(e) => setDailyIncentiveAmount(Number(e.target.value))}
              className="w-full px-3.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B192C]"
            />
            <p className="text-xs text-slate-500 mt-1">
              Default is ₹10 per PRESENT day. Changing this only affects newly marked
              PRESENT attendance; historical incentive records keep their original
              applicable rate.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="set-date-format"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Date Format
              </label>
              <select
                id="set-date-format"
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="DD-MM-YYYY">DD-MM-YYYY</option>
                <option value="DD MMM YYYY">DD MMM YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="set-currency"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Currency Symbol
              </label>
              <input
                id="set-currency"
                type="text"
                maxLength={4}
                value={currencySymbol}
                onChange={(e) => setCurrencySymbol(e.target.value || '₹')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="set-start-month"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Reporting Year Start Month
            </label>
            <select
              id="set-start-month"
              value={startMonth}
              onChange={(e) => handleStartMonthChange(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="set-end-month"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Reporting Year End Month
            </label>
            <select
              id="set-end-month"
              value={endMonth}
              onChange={(e) => setEndMonth(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 7 Department Names */}
        <div className="pt-4 border-t border-slate-100">
          <h3 className="font-display text-sm font-bold text-[#0B192C] mb-3">
            Department Display Names (7 Departments)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {deptEdits.map((d, index) => (
              <div key={d.id}>
                <label
                  htmlFor={`dept-name-${d.id}`}
                  className="block text-xs font-medium text-slate-500 mb-1"
                >
                  Department {index + 1}
                </label>
                <input
                  id={`dept-name-${d.id}`}
                  type="text"
                  required
                  value={d.name}
                  onChange={(e) =>
                    setDeptEdits((prev) =>
                      prev.map((item) =>
                        item.id === d.id ? { ...item, name: e.target.value } : item,
                      ),
                    )
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B192C]"
                />
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* Password & Authorized Administrators */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleChangePassword}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-[#0B192C]">
            <KeyRound className="w-4 h-4" />
            <h2 className="font-display text-base font-bold">
              Update Administrator Password
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Signed in as <strong>{user.email}</strong>.
          </p>

          {user.authProvider === 'password' && (
            <div>
              <label
                htmlFor="cur-pw"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Current Password
              </label>
              <input
                id="cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="new-pw"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              New Password (min. 8 characters)
            </label>
            <input
              id="new-pw"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-new-pw"
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Confirm New Password
            </label>
            <input
              id="confirm-new-pw"
              type="password"
              required
              minLength={8}
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <button
            type="submit"
            disabled={changingPassword}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] disabled:opacity-60 cursor-pointer"
          >
            {changingPassword ? 'Updating...' : 'Update Password'}
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#0B192C]">
            <ShieldPlus className="w-4 h-4" />
            <h2 className="font-display text-base font-bold">
              Authorized Administrators ({admins.length})
            </h2>
          </div>

          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
            {admins.map((a) => (
              <li
                key={a.id}
                className="px-3.5 py-2.5 flex items-center justify-between"
              >
                <div>
                  <p className="font-semibold text-[#0B192C]">{a.name}</p>
                  <p className="text-slate-500">{a.email}</p>
                </div>
                <span className="text-emerald-700 font-semibold">Admin</span>
              </li>
            ))}
          </ul>

          <form onSubmit={handleAddAdmin} className="pt-2 space-y-3">
            <p className="text-xs font-semibold text-slate-700">
              Authorize Another Hotel Administrator (Email or Google Account)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                required
                aria-label="New administrator name"
                value={newAdminName}
                onChange={(e) => setNewAdminName(e.target.value)}
                placeholder="Full Name"
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                required
                aria-label="New administrator email"
                value={newAdminEmail}
                onChange={(e) => setNewAdminEmail(e.target.value)}
                placeholder="Email Address"
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <input
              type="password"
              aria-label="Optional password for new administrator"
              value={newAdminPassword}
              onChange={(e) => setNewAdminPassword(e.target.value)}
              placeholder="Optional password (leave blank for Google Sign-In only)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={addingAdmin}
              className="px-4 py-2 text-sm font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {addingAdmin ? 'Adding...' : 'Authorize Administrator'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
