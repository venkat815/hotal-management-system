/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from './components/AppShell';
import { BackupRestoreView } from './components/BackupRestoreView';
import { DailyAttendanceView } from './components/DailyAttendanceView';
import { DailyReportView } from './components/DailyReportView';
import { DashboardView } from './components/DashboardView';
import { DepartmentWorkspaceView } from './components/DepartmentWorkspaceView';
import { EmployeeProfileView } from './components/EmployeeProfileView';
import { EmployeesView } from './components/EmployeesView';
import { IndividualReportsHubView } from './components/IndividualReportsHubView';
import { LoginPage } from './components/LoginPage';
import { MonthlyReportView } from './components/MonthlyReportView';
import { SettingsView } from './components/SettingsView';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import { YearlyReportView } from './components/YearlyReportView';
import { apiRequest, setInMemorySessionToken } from './lib/api';
import { firebaseLogOut } from './lib/firebase';
import type {
  ActiveRoute,
  AdminUser,
  AppSettings,
  DepartmentItem,
} from './types/app';

const DEFAULT_SETTINGS: AppSettings = {
  id: 1,
  hotelName: 'HOTEL THAVASI',
  hotelLogo: '/src/assets/images/hotel_thavasi_emblem_1797277740510.jpg',
  dailyIncentiveAmount: 10,
  reportingYearStartMonth: 11,
  reportingYearEndMonth: 10,
  dateFormat: 'DD-MM-YYYY',
  currencySymbol: '₹',
};

export default function App() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [route, setRoute] = useState<ActiveRoute>({ page: 'dashboard' });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [dataVersion, setDataVersion] = useState(0);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4500);
  }, []);

  const loadConfig = useCallback(async () => {
    const res = await apiRequest<{
      settings: AppSettings;
      departments: DepartmentItem[];
    }>('/api/settings');
    if (res.settings) setSettings(res.settings);
    if (res.departments) setDepartments(res.departments);
  }, []);

  // Restore remembered login session (HttpOnly cookie or Firebase Auth persistence)
  useEffect(() => {
    let active = true;
    apiRequest<{ authenticated: boolean; user: AdminUser | null }>('/api/auth/session')
      .then(async (res) => {
        if (!active) return;
        if (res.authenticated && res.user) {
          setUser(res.user);
          await loadConfig();
        } else {
          setUser(null);
        }
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, [loadConfig]);

  const handleAuthenticated = async (authedUser: AdminUser) => {
    setUser(authedUser);
    try {
      await loadConfig();
    } catch {
      // Handled gracefully by individual views
    }
    setRoute({ page: 'dashboard' });
    notify('success', `Welcome back, ${authedUser.name}.`);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed with local sign-out regardless
    }
    try {
      await firebaseLogOut();
    } catch {
      // Ignore Firebase sign-out error if password-only session
    }
    setInMemorySessionToken(null);
    setUser(null);
    setRoute({ page: 'dashboard' });
    notify('success', 'Signed out securely.');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#0B192C] flex flex-col items-center justify-center text-white gap-4">
        <img
          src={DEFAULT_SETTINGS.hotelLogo}
          alt="Hotel Thavasi Crest"
          referrerPolicy="no-referrer"
          className="w-14 h-14 rounded-xl border border-white/15 object-cover"
        />
        <p className="font-display text-sm font-semibold tracking-wide text-slate-200">
          Loading Hotel Thavasi Attendance System...
        </p>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginPage onAuthenticated={handleAuthenticated} />
        <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
      </>
    );
  }

  const renderMainPage = () => {
    switch (route.page) {
      case 'dashboard':
        return (
          <DashboardView
            key={`dash-${dataVersion}`}
            settings={settings}
            departments={departments}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'department': {
        const dept =
          departments.find((d) => d.code === route.departmentCode) ||
          departments[0];
        if (!dept) {
          return (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
              Loading department workspace...
            </div>
          );
        }
        return (
          <DepartmentWorkspaceView
            key={`dept-${dept.id}-${dataVersion}`}
            department={dept}
            departments={departments}
            settings={settings}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      }
      case 'all-employees':
        return (
          <EmployeesView
            key={`emps-${dataVersion}`}
            settings={settings}
            departments={departments}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'daily-attendance':
        return (
          <DailyAttendanceView
            key={`att-${route.departmentId ?? 'all'}-${route.date ?? 'today'}-${dataVersion}`}
            settings={settings}
            departments={departments}
            initialDepartmentId={route.departmentId}
            initialDate={route.date}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'individual-reports':
        return (
          <IndividualReportsHubView
            mode="monthly"
            settings={settings}
            departments={departments}
            onNavigate={setRoute}
          />
        );
      case 'incentive-statements':
        return (
          <IndividualReportsHubView
            mode="yearly-statement"
            settings={settings}
            departments={departments}
            onNavigate={setRoute}
          />
        );
      case 'employee-profile':
        return (
          <EmployeeProfileView
            key={`prof-${route.employeeId}-${dataVersion}`}
            employeeId={route.employeeId}
            initialTab={route.initialTab}
            settings={settings}
            departments={departments}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'daily-report':
        return (
          <DailyReportView
            key={`drep-${dataVersion}`}
            settings={settings}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'monthly-report':
        return (
          <MonthlyReportView
            key={`mrep-${dataVersion}`}
            settings={settings}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'yearly-report':
        return (
          <YearlyReportView
            key={`yrep-${dataVersion}`}
            settings={settings}
            onNavigate={setRoute}
            onNotify={notify}
          />
        );
      case 'backup':
        return (
          <BackupRestoreView
            onNotify={notify}
            onDataRestored={async () => {
              await loadConfig();
              setDataVersion((v) => v + 1);
            }}
          />
        );
      case 'settings':
        return (
          <SettingsView
            user={user}
            settings={settings}
            departments={departments}
            onUpdated={(nextSettings, nextDepts) => {
              setSettings(nextSettings);
              setDepartments(nextDepts);
              setDataVersion((v) => v + 1);
            }}
            onNotify={notify}
          />
        );
    }
  };

  return (
    <>
      <AppShell
        user={user}
        settings={settings}
        departments={departments}
        route={route}
        onNavigate={setRoute}
        onLogout={handleLogout}
      >
        {renderMainPage()}
      </AppShell>
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
