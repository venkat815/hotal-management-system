/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { ActionEffectsOverlay } from './components/ActionEffectsOverlay';
import { AppShell } from './components/AppShell';
import { BackupRestoreView } from './components/BackupRestoreView';
import { DailyAttendanceView } from './components/DailyAttendanceView';
import { DailyReportView } from './components/DailyReportView';
import { DashboardView } from './components/DashboardView';
import { DepartmentWorkspaceView } from './components/DepartmentWorkspaceView';
import { EmployeeFormModal } from './components/EmployeeFormModal';
import { EmployeeProfileView } from './components/EmployeeProfileView';
import { EmployeesView } from './components/EmployeesView';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  FoodBurstOverlay,
  type FoodBurstEvent,
} from './components/FoodBurstOverlay';
import { IndividualReportsHubView } from './components/IndividualReportsHubView';
import { LoginPage } from './components/LoginPage';
import { MonthlyReportView } from './components/MonthlyReportView';
import { SettingsView } from './components/SettingsView';
import { ToastBanner, type ToastMessage } from './components/ToastBanner';
import { YearlyReportView } from './components/YearlyReportView';
import { auth, firebaseLogOut, testConnection } from './lib/firebase';
import {
  ensureUserWorkspace,
  getSettingsAndDepartments,
} from './lib/firestoreService';
import { triggerGlobalSaveHandlers } from './lib/saveRegistry';
import type {
  ActiveRoute,
  AdminUser,
  AppSettings,
  DepartmentItem,
  EmployeeRow,
} from './types/app';
import {
  createActionEffectBurst,
  detectActionEffectFromDepartment,
  type ActionEffectBurst,
  type ActionEffectType,
  type EffectOrigin,
} from './utils/effectAnimations';
import {
  detectFoodCategoryFromDepartment,
  resolveGlobalShortcutAction,
  type FoodAnimationCategory,
} from './utils/shortcutsAndAnimations';

const DEFAULT_SETTINGS: AppSettings = {
  id: 1,
  hotelName: 'HOTEL THAVASI',
  hotelLogo: '/assets/aistudio/Gemini_Generated_Image_91st0d91st0d91st_9fff1c20.png',
  dailyIncentiveAmount: 10,
  reportingYearStartMonth: 11,
  reportingYearEndMonth: 10,
  dateFormat: 'DD-MM-YYYY',
  currencySymbol: '₹',
};

function getInitialAuthModeFromUrl(): 'login' | 'register' | 'forgot' {
  const path = window.location.pathname.toLowerCase();
  if (path === '/register' || path === '/signup') return 'register';
  if (path === '/forgot-password') return 'forgot';
  return 'login';
}

function getRoutePath(route: ActiveRoute): string {
  switch (route.page) {
    case 'dashboard':
      return '/dashboard';
    case 'department':
      return `/departments/${route.departmentCode.toLowerCase()}`;
    case 'all-employees':
      return '/employees';
    case 'daily-attendance':
      return '/attendance';
    case 'individual-reports':
      return '/reports/individual';
    case 'employee-profile':
      return `/employees/${route.employeeId}`;
    case 'daily-report':
      return '/reports/daily';
    case 'monthly-report':
      return '/reports/monthly';
    case 'yearly-report':
      return '/reports/yearly';
    case 'incentive-statements':
      return '/reports/incentives';
    case 'backup':
      return '/backup';
    case 'settings':
      return '/settings';
  }
}

function AppContent() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [unverifiedFirebaseUser, setUnverifiedFirebaseUser] =
    useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [route, setRoute] = useState<ActiveRoute>({ page: 'dashboard' });
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [dataVersion, setDataVersion] = useState(0);
  const [foodBurst, setFoodBurst] = useState<FoodBurstEvent | null>(null);
  const [actionEffects, setActionEffects] = useState<ActionEffectBurst[]>([]);
  const [globalAddModalOpen, setGlobalAddModalOpen] = useState(false);

  const foodBurstSeqRef = useRef(0);
  const actionEffectSeqRef = useRef(0);
  const lastFoodSelectionRef = useRef<FoodAnimationCategory | null>(null);
  const savingShortcutRef = useRef(false);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((current) => (current?.id === id ? null : current));
    }, 4500);
  }, []);

  const triggerFoodAnimation = useCallback((category: FoodAnimationCategory) => {
    foodBurstSeqRef.current += 1;
    lastFoodSelectionRef.current = category;
    setFoodBurst({ burstId: foodBurstSeqRef.current, category });
    try {
      window.localStorage.setItem('ht_last_food_selection', category);
    } catch {
      // Ignore storage restrictions
    }
  }, []);

  const triggerActionEffect = useCallback(
    (type: ActionEffectType, origin?: EffectOrigin) => {
      actionEffectSeqRef.current += 1;
      const nextId = actionEffectSeqRef.current;
      let clampedOrigin = origin;
      if (origin && typeof window !== 'undefined') {
        clampedOrigin = {
          x: Math.max(60, Math.min(window.innerWidth - 60, Math.round(origin.x))),
          y: Math.max(60, Math.min(window.innerHeight - 60, Math.round(origin.y))),
        };
      }
      const burst = createActionEffectBurst(nextId, type, clampedOrigin);
      setActionEffects((prev) => [...prev.slice(-3), burst]);
    },
    [],
  );

  const handleActionEffectComplete = useCallback((completedId: number) => {
    setActionEffects((prev) => prev.filter((b) => b.burstId !== completedId));
  }, []);

  const navigateTo = useCallback(
    (next: ActiveRoute) => {
      setRoute(next);
      if (next.page === 'department') {
        const matchedDept = departments.find((d) => d.code === next.departmentCode);
        const category =
          detectFoodCategoryFromDepartment(next.departmentCode) ||
          detectFoodCategoryFromDepartment(matchedDept?.name);
        if (category) {
          triggerFoodAnimation(category);
        }
        const effect =
          detectActionEffectFromDepartment(next.departmentCode) ||
          detectActionEffectFromDepartment(matchedDept?.name);
        if (effect) {
          triggerActionEffect(effect);
        }
      }
      try {
        const targetPath = getRoutePath(next);
        if (window.location.pathname !== targetPath) {
          window.history.pushState(null, '', targetPath);
        }
      } catch {
        // Ignore history errors in restricted iframe contexts
      }
    },
    [departments, triggerFoodAnimation, triggerActionEffect],
  );

  const syncAuthPath = useCallback((mode: 'login' | 'register' | 'forgot') => {
    try {
      const target =
        mode === 'register'
          ? '/register'
          : mode === 'forgot'
            ? '/forgot-password'
            : '/login';
      if (window.location.pathname !== target) {
        window.history.replaceState(null, '', target);
      }
    } catch {
      // Ignore history errors
    }
  }, []);

  const hydrateWorkspace = useCallback(
    async (fbUser: User) => {
      setLoadingWorkspace(true);
      setWorkspaceError(null);
      try {
        const res = await ensureUserWorkspace(fbUser);
        setUser(res.user);
        setSettings(res.settings);
        setDepartments(res.departments);
        setUnverifiedFirebaseUser(null);
        try {
          if (
            window.location.pathname === '/' ||
            window.location.pathname === '/login' ||
            window.location.pathname === '/register' ||
            window.location.pathname === '/forgot-password'
          ) {
            window.history.replaceState(null, '', '/dashboard');
          }
        } catch {
          // Ignore
        }
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to initialize your Cloud Firestore workspace.';
        setWorkspaceError(msg);
      } finally {
        setLoadingWorkspace(false);
      }
    },
    [],
  );

  // Boot Firestore connectivity check
  useEffect(() => {
    void testConnection();
  }, []);

  // Auth Readiness Gate via Firebase onAuthStateChanged
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setUnverifiedFirebaseUser(null);
        setDepartments([]);
        setWorkspaceError(null);
        setAuthReady(true);
        try {
          const p = window.location.pathname.toLowerCase();
          if (p !== '/register' && p !== '/forgot-password' && p !== '/login') {
            window.history.replaceState(null, '', '/login');
          }
        } catch {
          // Ignore
        }
        return;
      }

      if (!fbUser.emailVerified) {
        setUser(null);
        setUnverifiedFirebaseUser(fbUser);
        setAuthReady(true);
        return;
      }

      await hydrateWorkspace(fbUser);
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [hydrateWorkspace]);

  const handleRefreshVerification = async () => {
    const current = auth.currentUser;
    if (!current) return;
    await current.reload();
    await current.getIdToken(true);
    if (current.emailVerified) {
      await hydrateWorkspace(current);
      notify('success', 'Email verified. Welcome to Hotel Thavasi Attendance System.');
    } else {
      notify(
        'error',
        'Email is not verified yet. Please click the verification link in your inbox first.',
      );
    }
  };

  const loadConfig = useCallback(async () => {
    const res = await getSettingsAndDepartments();
    setSettings(res.settings);
    setDepartments(res.departments);
  }, []);

  // Global keyboard shortcuts: Ctrl+A (Add Employee) & Ctrl+S (Save All Data)
  useEffect(() => {
    const handleKeyDown = async (event: KeyboardEvent) => {
      const action = resolveGlobalShortcutAction(event, {
        isAuthenticated: Boolean(user),
      });

      if (action === 'OPEN_ADD_EMPLOYEE') {
        event.preventDefault();
        event.stopPropagation();
        setGlobalAddModalOpen(true);
        return;
      }

      if (action === 'SAVE_ALL') {
        event.preventDefault();
        event.stopPropagation();
        if (savingShortcutRef.current) return;
        savingShortcutRef.current = true;
        try {
          try {
            window.localStorage.setItem(
              'ht_workspace_snapshot',
              JSON.stringify({
                lastFoodSelection: lastFoodSelectionRef.current,
                activeRoute: route.page,
                savedAt: new Date().toISOString(),
              }),
            );
          } catch {
            // Ignore storage restrictions
          }

          const result = await triggerGlobalSaveHandlers();
          if (!result.ok) {
            notify(
              'error',
              result.errorMessage || 'Failed to save data. Please check your entries.',
            );
          } else {
            notify('success', 'Data Saved Successfully!');
          }
        } finally {
          savingShortcutRef.current = false;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [user, route.page, notify]);

  const handleGlobalEmployeeSaved = useCallback(
    (emp: EmployeeRow, isEdit: boolean) => {
      notify(
        'success',
        isEdit
          ? `Updated ${emp.name} (${emp.employeeCode}).`
          : `Added ${emp.name} (${emp.employeeCode}) to ${emp.departmentName}.`,
      );
      setDataVersion((v) => v + 1);
    },
    [notify],
  );

  const handleLogout = async () => {
    try {
      await firebaseLogOut();
    } catch {
      // Ignore error and clear local state
    }
    setUser(null);
    setUnverifiedFirebaseUser(null);
    setGlobalAddModalOpen(false);
    setFoodBurst(null);
    setActionEffects([]);
    setRoute({ page: 'dashboard' });
    syncAuthPath('login');
    notify('success', 'Signed out securely.');
  };

  if (!authReady || loadingWorkspace) {
    return (
      <div className="min-h-screen bg-[#0B192C] flex flex-col items-center justify-center text-white gap-4">
        <img
          src={DEFAULT_SETTINGS.hotelLogo}
          alt="Hotel Thavasi Logo"
          referrerPolicy="no-referrer"
          className="w-16 h-16 rounded-xl border border-white/20 bg-[#FAF8F3] p-1 object-contain"
        />
        <p className="font-display text-sm font-semibold tracking-wide text-slate-200">
          Loading Hotel Thavasi Attendance System...
        </p>
      </div>
    );
  }

  if (workspaceError) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 space-y-4 text-center">
          <h1 className="font-display text-xl font-bold text-[#0B192C]">
            Workspace Initialization Error
          </h1>
          <p className="text-sm text-slate-600 break-words">{workspaceError}</p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => auth.currentUser && hydrateWorkspace(auth.currentUser)}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] cursor-pointer"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Protected Route Guard: Unauthenticated or unverified users ALWAYS see Login / Verification view
  if (!user) {
    return (
      <>
        <LoginPage
          initialMode={getInitialAuthModeFromUrl()}
          pendingVerificationEmail={unverifiedFirebaseUser?.email || null}
          onRefreshVerification={handleRefreshVerification}
          onModeChange={syncAuthPath}
        />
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
            onNavigate={navigateTo}
            onNotify={notify}
            onTriggerFoodAnimation={triggerFoodAnimation}
            onTriggerActionEffect={triggerActionEffect}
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
            onNavigate={navigateTo}
            onNotify={notify}
            onTriggerFoodAnimation={triggerFoodAnimation}
            onTriggerActionEffect={triggerActionEffect}
          />
        );
      }
      case 'all-employees':
        return (
          <EmployeesView
            key={`emps-${dataVersion}`}
            settings={settings}
            departments={departments}
            onNavigate={navigateTo}
            onNotify={notify}
            onTriggerFoodAnimation={triggerFoodAnimation}
            onTriggerActionEffect={triggerActionEffect}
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
            onNavigate={navigateTo}
            onNotify={notify}
            onTriggerFoodAnimation={triggerFoodAnimation}
            onTriggerActionEffect={triggerActionEffect}
          />
        );
      case 'individual-reports':
        return (
          <IndividualReportsHubView
            mode="monthly"
            settings={settings}
            departments={departments}
            onNavigate={navigateTo}
            onTriggerActionEffect={triggerActionEffect}
          />
        );
      case 'incentive-statements':
        return (
          <IndividualReportsHubView
            mode="yearly-statement"
            settings={settings}
            departments={departments}
            onNavigate={navigateTo}
            onTriggerActionEffect={triggerActionEffect}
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
            onNavigate={navigateTo}
            onNotify={notify}
            onTriggerFoodAnimation={triggerFoodAnimation}
            onTriggerActionEffect={triggerActionEffect}
          />
        );
      case 'daily-report':
        return (
          <DailyReportView
            key={`drep-${dataVersion}`}
            settings={settings}
            onNavigate={navigateTo}
            onNotify={notify}
          />
        );
      case 'monthly-report':
        return (
          <MonthlyReportView
            key={`mrep-${dataVersion}`}
            settings={settings}
            onNavigate={navigateTo}
            onNotify={notify}
          />
        );
      case 'yearly-report':
        return (
          <YearlyReportView
            key={`yrep-${dataVersion}`}
            settings={settings}
            onNavigate={navigateTo}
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

  const activeDepartmentId =
    route.page === 'department'
      ? departments.find((d) => d.code === route.departmentCode)?.id
      : undefined;

  return (
    <>
      <AppShell
        user={user}
        settings={settings}
        departments={departments}
        route={route}
        onNavigate={navigateTo}
        onLogout={handleLogout}
        onTriggerActionEffect={triggerActionEffect}
      >
        {renderMainPage()}
      </AppShell>
      <EmployeeFormModal
        open={globalAddModalOpen}
        departments={departments}
        defaultDepartmentId={activeDepartmentId}
        onTriggerFoodAnimation={triggerFoodAnimation}
        onTriggerActionEffect={triggerActionEffect}
        onClose={() => setGlobalAddModalOpen(false)}
        onSaved={handleGlobalEmployeeSaved}
      />
      <FoodBurstOverlay
        burst={foodBurst}
        onComplete={(completedId) =>
          setFoodBurst((current) =>
            current?.burstId === completedId ? null : current,
          )
        }
      />
      <ActionEffectsOverlay
        bursts={actionEffects}
        onComplete={handleActionEffectComplete}
      />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
