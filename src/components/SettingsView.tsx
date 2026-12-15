import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import {
  registerSaveHandler,
  type SaveHandlerResult,
} from '../lib/saveRegistry';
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

const DEFAULT_LOGO =
  '/assets/aistudio/Gemini_Generated_Image_91st0d91st0d91st_9fff1c20.png';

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

  // Authorized account overview & password change
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const hasUnsavedChanges =
    hotelName !== settings.hotelName ||
    hotelLogo !== settings.hotelLogo ||
    dailyIncentiveAmount !== settings.dailyIncentiveAmount ||
    startMonth !== settings.reportingYearStartMonth ||
    endMonth !== settings.reportingYearEndMonth ||
    dateFormat !== settings.dateFormat ||
    currencySymbol !== settings.currencySymbol ||
    deptEdits.some((d) => {
      const orig = departments.find((o) => o.id === d.id);
      return orig && orig.name !== d.name;
    });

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

  const performSaveSettings = useCallback(
    async (options?: { fromShortcut?: boolean }): Promise<SaveHandlerResult> => {
      if (options?.fromShortcut && !hasUnsavedChanges) {
        return { status: 'skipped' };
      }

      const trimmedLogo = hotelLogo.trim() || DEFAULT_LOGO;
      if (trimmedLogo.length > 500) {
        const msg =
          'Logo URL must be 500 characters or fewer. Please use a hosted image URL or the default crest.';
        if (!options?.fromShortcut) onNotify('error', msg);
        return { status: 'error', message: msg };
      }
      if (
        !trimmedLogo.startsWith('/') &&
        !trimmedLogo.startsWith('https://') &&
        !trimmedLogo.startsWith('http://')
      ) {
        const msg = 'Logo URL must start with "/", "https://", or "http://".';
        if (!options?.fromShortcut) onNotify('error', msg);
        return { status: 'error', message: msg };
      }

      setSavingSettings(true);
      try {
        const res = await apiRequest<{
          settings: AppSettings;
          departments: DepartmentItem[];
        }>('/api/settings', {
          method: 'PUT',
          body: JSON.stringify({
            hotelName,
            hotelLogo: trimmedLogo,
            dailyIncentiveAmount,
            reportingYearStartMonth: startMonth,
            reportingYearEndMonth: endMonth,
            dateFormat,
            currencySymbol,
            departments: deptEdits,
          }),
        });
        onUpdated(res.settings, res.departments);
        if (!options?.fromShortcut) {
          onNotify(
            'success',
            'Hotel settings and department names saved to Cloud Firestore. Historical incentive records retain their original rates.',
          );
        }
        return { status: 'saved' };
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : 'Failed to save settings.';
        if (!options?.fromShortcut) onNotify('error', msg);
        return { status: 'error', message: msg };
      } finally {
        setSavingSettings(false);
      }
    },
    [
      hasUnsavedChanges,
      hotelName,
      hotelLogo,
      dailyIncentiveAmount,
      startMonth,
      endMonth,
      dateFormat,
      currencySymbol,
      deptEdits,
      onUpdated,
      onNotify,
    ],
  );

  useEffect(() => {
    return registerSaveHandler(
      'settings-view',
      () => performSaveSettings({ fromShortcut: true }),
      50,
    );
  }, [performSaveSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await performSaveSettings({ fromShortcut: false });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword) {
      onNotify('error', 'Please enter your current password.');
      return;
    }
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
      onNotify('success', 'Account password updated successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to change password.',
      );
    } finally {
      setChangingPassword(false);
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
          names, reporting year cycle, and Firebase account security.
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
              maxLength={120}
              value={hotelName}
              onChange={(e) => setHotelName(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B192C]"
            />
          </div>

          <div>
            <label
              htmlFor="set-hotel-logo"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Hotel Logo URL
            </label>
            <div className="flex items-center gap-3">
              <img
                src={hotelLogo || DEFAULT_LOGO}
                alt="Hotel Logo Preview"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-lg object-contain bg-[#FAF8F3] p-0.5 border border-slate-200 shrink-0"
              />
              <input
                id="set-hotel-logo"
                type="text"
                maxLength={500}
                value={hotelLogo}
                onChange={(e) => setHotelLogo(e.target.value)}
                placeholder={DEFAULT_LOGO}
                className="flex-1 min-w-0 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B192C]"
              />
              {hotelLogo !== DEFAULT_LOGO && (
                <button
                  type="button"
                  onClick={() => setHotelLogo(DEFAULT_LOGO)}
                  title="Reset to Hotel Thavasi Crest"
                  className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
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
              Default is ₹10 per PRESENT day. Changing this only affects newly
              marked PRESENT attendance; historical incentive records keep their
              original applicable rate.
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
                  maxLength={60}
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

      {/* Account Security & Firebase Authentication Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#0B192C]">
            <KeyRound className="w-4 h-4" />
            <h2 className="font-display text-base font-bold">
              Account Password Security
            </h2>
          </div>
          <p className="text-xs text-slate-500">
            Signed in as <strong>{user.email}</strong> via{' '}
            <strong className="capitalize">{user.authProvider}</strong>{' '}
            authentication.
          </p>

          {user.authProvider === 'google' ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 leading-relaxed space-y-2">
              <p className="font-semibold text-[#0B192C]">
                Managed by Google Account Security
              </p>
              <p>
                Your Hotel Thavasi session is authenticated using Google Sign-In.
                To change your password or 2-Step Verification settings, manage
                your Google Account security settings directly.
              </p>
            </div>
          ) : (
            <form onSubmit={handleChangePassword} className="space-y-4">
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
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-[#0B192C]">
            <ShieldCheck className="w-4 h-4" />
            <h2 className="font-display text-base font-bold">
              Authorized Account &amp; Workspace Protection
            </h2>
          </div>

          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
            {(admins.length > 0
              ? admins
              : [
                  {
                    id: 1,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    isActive: true,
                  },
                ]
            ).map((a) => (
              <li
                key={a.id}
                className="px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#0B192C] truncate">{a.name}</p>
                  <p className="text-slate-500 truncate">{a.email}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{a.role === 'admin' ? 'Admin' : 'Verified'}</span>
                </span>
              </li>
            ))}
          </ul>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 leading-relaxed space-y-1.5">
            <p className="font-semibold text-[#0B192C]">
              Firebase Authentication &amp; Cloud Firestore Rules
            </p>
            <p>
              Additional hotel managers can create an account from the Login
              screen using Email &amp; Password or Google Sign-In. Cloud Firestore
              security rules isolate each workspace by verified user ID and prevent
              unauthorized access.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
