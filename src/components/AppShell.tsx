import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  Briefcase,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  ChefHat,
  CreditCard,
  DatabaseBackup,
  FileBarChart2,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Search,
  Settings,
  UserCheck,
  Users,
  Utensils,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ActiveRoute,
  AdminUser,
  AppSettings,
  DepartmentItem,
  GlobalSearchResult,
} from '../types/app';
import type {
  ActionEffectType,
  EffectOrigin,
} from '../utils/effectAnimations';

interface AppShellProps {
  user: AdminUser;
  settings: AppSettings;
  departments: DepartmentItem[];
  route: ActiveRoute;
  onNavigate: (route: ActiveRoute) => void;
  onLogout: () => void;
  onTriggerActionEffect?: (type: ActionEffectType, origin?: EffectOrigin) => void;
  children: React.ReactNode;
}

const DEPT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  NON_VEG: UtensilsCrossed,
  VEG: Utensils,
  KITCHEN: ChefHat,
  CASHIER: CreditCard,
  MANAGER: Briefcase,
  BILLING: Receipt,
  OTHER: Building2,
};

function getPageBreadcrumb(route: ActiveRoute, departments: DepartmentItem[]): string {
  switch (route.page) {
    case 'dashboard':
      return 'Dashboard';
    case 'department': {
      const dept = departments.find((d) => d.code === route.departmentCode);
      return `Departments / ${dept?.name || route.departmentCode}`;
    }
    case 'all-employees':
      return 'Staff / All Employees';
    case 'daily-attendance':
      return 'Operations / Daily Attendance';
    case 'individual-reports':
      return 'Reports / Individual Employee Reports';
    case 'employee-profile':
      return 'Staff / Employee Profile';
    case 'daily-report':
      return 'Reports / Daily Overall Reports';
    case 'monthly-report':
      return 'Reports / Monthly Reports';
    case 'yearly-report':
      return 'Reports / Yearly Reports (Nov–Oct)';
    case 'incentive-statements':
      return 'Reports / Incentive Statements';
    case 'backup':
      return 'Administration / Database Backup';
    case 'settings':
      return 'Administration / Settings';
  }
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  settings,
  departments,
  route,
  onNavigate,
  onLogout,
  onTriggerActionEffect,
  children,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GlobalSearchResult[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      apiRequest<{ results: GlobalSearchResult[] }>(
        `/api/search?q=${encodeURIComponent(q)}`,
      )
        .then((data) => {
          if (active) setSearchResults(data.results || []);
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(event.target as Node)
      ) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const navigateAndClose = (next: ActiveRoute) => {
    onNavigate(next);
    setMobileMenuOpen(false);
  };

  const navItemClass = (active: boolean) =>
    `w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
      active
        ? 'bg-white text-[#0B192C] font-semibold'
        : 'text-slate-300 hover:bg-white/10 hover:text-white'
    }`;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-[#0B192C] text-white">
      <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigateAndClose({ page: 'dashboard' })}
          className="flex items-center gap-3 text-left min-w-0 cursor-pointer"
        >
          <img
            src={settings.hotelLogo}
            alt={`${settings.hotelName} logo`}
            referrerPolicy="no-referrer"
            className="w-10 h-10 rounded-lg object-contain bg-[#FAF8F3] p-0.5 border border-white/20 shrink-0"
          />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white truncate">
              {settings.hotelName}
            </p>
            <p className="text-[11px] text-slate-400 truncate">
              Attendance &amp; Incentives
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden text-slate-300 hover:text-white p-1"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav
        aria-label="Primary Navigation"
        className="flex-1 overflow-y-auto px-3 py-3 space-y-3"
      >
        <div>
          <button
            type="button"
            onClick={() => navigateAndClose({ page: 'dashboard' })}
            className={navItemClass(route.page === 'dashboard')}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Dashboard</span>
          </button>
        </div>

        <div>
          <p className="px-3 mb-1 text-[11px] font-semibold tracking-wider text-slate-400">
            Departments
          </p>
          <div className="space-y-0.5">
            {departments.map((dept) => {
              const Icon = DEPT_ICONS[dept.code] || Building2;
              const isActive =
                route.page === 'department' && route.departmentCode === dept.code;
              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() =>
                    navigateAndClose({
                      page: 'department',
                      departmentCode: dept.code,
                    })
                  }
                  className={navItemClass(isActive)}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{dept.name}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-3 mb-1 text-[11px] font-semibold tracking-wider text-slate-400">
            Staff &amp; Operations
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'all-employees' })}
              className={navItemClass(
                route.page === 'all-employees' || route.page === 'employee-profile',
              )}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>All Employees</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'daily-attendance' })}
              className={navItemClass(route.page === 'daily-attendance')}
            >
              <CalendarCheck className="w-4 h-4 shrink-0" />
              <span>Daily Attendance</span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-3 mb-1 text-[11px] font-semibold tracking-wider text-slate-400">
            Reports &amp; Statements
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'individual-reports' })}
              className={navItemClass(route.page === 'individual-reports')}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span className="truncate">Individual Employee Reports</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'daily-report' })}
              className={navItemClass(route.page === 'daily-report')}
            >
              <CalendarDays className="w-4 h-4 shrink-0" />
              <span className="truncate">Daily Overall Reports</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'monthly-report' })}
              className={navItemClass(route.page === 'monthly-report')}
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span className="truncate">Monthly Reports</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'yearly-report' })}
              className={navItemClass(route.page === 'yearly-report')}
            >
              <CalendarRange className="w-4 h-4 shrink-0" />
              <span className="truncate">Yearly Reports (Nov–Oct)</span>
            </button>
            <button
              type="button"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                onTriggerActionEffect?.('INCENTIVE', {
                  x: rect.left + rect.width / 2,
                  y: rect.top + rect.height / 2,
                });
                navigateAndClose({ page: 'incentive-statements' });
              }}
              className={navItemClass(route.page === 'incentive-statements')}
            >
              <Award className="w-4 h-4 shrink-0" />
              <span className="truncate">Incentive Statements</span>
            </button>
          </div>
        </div>

        <div>
          <p className="px-3 mb-1 text-[11px] font-semibold tracking-wider text-slate-400">
            System
          </p>
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'backup' })}
              className={navItemClass(route.page === 'backup')}
            >
              <DatabaseBackup className="w-4 h-4 shrink-0" />
              <span>Database Backup</span>
            </button>
            <button
              type="button"
              onClick={() => navigateAndClose({ page: 'settings' })}
              className={navItemClass(route.page === 'settings')}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span>Settings</span>
            </button>
          </div>
        </div>
      </nav>

      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-red-200 hover:bg-red-500/15 hover:text-white transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-[268px] shrink-0 sticky top-0 h-screen no-print">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-72 max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Close menu backdrop"
            onClick={() => setMobileMenuOpen(false)}
            className="flex-1 bg-slate-900/50"
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0B192C] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-display text-sm sm:text-base font-semibold text-[#0B192C] truncate">
              {getPageBreadcrumb(route, departments)}
            </span>
          </div>

          {/* Global Instant Search */}
          <div ref={searchBoxRef} className="relative flex-1 max-w-md">
            <label htmlFor="global-employee-search" className="sr-only">
              Global search employees by name, ID, mobile, or department
            </label>
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="global-employee-search"
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search name, ID, mobile, or department..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B192C]/15 focus:border-[#0B192C]"
            />

            {searchOpen && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden z-40">
                {searching ? (
                  <div className="px-4 py-3 text-xs text-slate-500">Searching...</div>
                ) : searchResults.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-500">
                    No matching employees found for &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                    {searchResults.map((emp) => (
                      <li key={emp.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            onNavigate({
                              page: 'employee-profile',
                              employeeId: emp.id,
                            });
                          }}
                          className="w-full px-4 py-2.5 text-left hover:bg-slate-50 flex items-center justify-between gap-3 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#0B192C] truncate">
                              {emp.name}
                            </p>
                            <p className="text-xs text-slate-500 font-mono-num truncate">
                              {emp.employeeCode} · {emp.departmentName} · {emp.mobile}
                            </p>
                          </div>
                          <span
                            className={`text-xs font-medium shrink-0 ${
                              emp.status === 'ACTIVE'
                                ? 'text-emerald-700'
                                : 'text-slate-500'
                            }`}
                          >
                            {emp.status === 'ACTIVE' ? 'Active' : 'Archived'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Admin Identity */}
          <div className="hidden sm:flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-xs font-semibold text-[#0B192C] leading-tight">
                {user.name}
              </p>
              <p className="text-[11px] text-slate-500 leading-tight">{user.email}</p>
            </div>
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#0B192C] text-white flex items-center justify-center text-xs font-bold shrink-0">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

// Keep unused icons cleanly typed if referenced later
export const _NavIconsRef = { FileBarChart2, FileSpreadsheet };
