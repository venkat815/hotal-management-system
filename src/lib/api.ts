import { changeCurrentUserPassword } from './firebase';
import {
  archiveEmployee,
  createEmployee,
  exportDataset,
  exportFullBackup,
  getAttendanceSheet,
  getDailyReport,
  getDashboardData,
  getEmployeeProfile,
  getMonthlyReport,
  getSettingsAndDepartments,
  getYearlyReport,
  listAuthorizedAdmins,
  listEmployees,
  restoreFullBackup,
  saveAttendanceBatch,
  searchEmployees,
  updateEmployee,
  updateSettingsAndDepartments,
} from './firestoreService';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number = 400) {
    super(message);
    this.status = status;
  }
}

export function setInMemorySessionToken(_token: string | null) {
  // Retained for backward compatibility; Firebase Auth manages session persistence natively.
}

function parseBody(body: BodyInit | null | undefined): Record<string, unknown> {
  if (!body || typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof Error) {
    // Parse structured FirestoreErrorInfo JSON if present to give friendly UI text
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (parsed && typeof parsed.error === 'string') {
        return new ApiError(parsed.error, 403);
      }
    } catch {
      // Standard error message
    }
    return new ApiError(err.message, 400);
  }
  return new ApiError('Operation failed. Please try again.', 500);
}

/**
 * Unified client-side Firestore dispatcher preserving all existing route contracts
 * so every Hotel Thavasi view works seamlessly on Cloud Firestore and Vercel static hosting.
 */
export async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const parsed = new URL(url, 'http://localhost');
  const pathname = parsed.pathname;
  const params = parsed.searchParams;
  const body = parseBody(options.body);

  try {
    // Settings & Departments
    if (pathname === '/api/settings' && method === 'GET') {
      return (await getSettingsAndDepartments()) as T;
    }
    if (pathname === '/api/settings' && method === 'PUT') {
      return (await updateSettingsAndDepartments(body as Parameters<typeof updateSettingsAndDepartments>[0])) as T;
    }

    // Dashboard
    if (pathname === '/api/dashboard' && method === 'GET') {
      return (await getDashboardData(params.get('date') || undefined)) as T;
    }

    // Global Search
    if (pathname === '/api/search' && method === 'GET') {
      return (await searchEmployees(params.get('q') || '')) as T;
    }

    // Employees CRUD
    if (pathname === '/api/employees' && method === 'GET') {
      return (await listEmployees({
        departmentId: params.get('departmentId'),
        status: params.get('status'),
        search: params.get('search'),
      })) as T;
    }
    if (pathname === '/api/employees' && method === 'POST') {
      return (await createEmployee(body as Parameters<typeof createEmployee>[0])) as T;
    }

    const empProfileMatch = pathname.match(/^\/api\/employees\/(\d+)\/profile$/);
    if (empProfileMatch && method === 'GET') {
      return (await getEmployeeProfile(Number(empProfileMatch[1]), {
        month: params.get('month') ? Number(params.get('month')) : undefined,
        year: params.get('year') ? Number(params.get('year')) : undefined,
        reportingYear: params.get('reportingYear')
          ? Number(params.get('reportingYear'))
          : undefined,
      })) as T;
    }

    const empIdMatch = pathname.match(/^\/api\/employees\/(\d+)$/);
    if (empIdMatch && method === 'PUT') {
      return (await updateEmployee(
        Number(empIdMatch[1]),
        body as Parameters<typeof updateEmployee>[1],
      )) as T;
    }
    if (empIdMatch && method === 'DELETE') {
      return (await archiveEmployee(Number(empIdMatch[1]))) as T;
    }

    // Daily Attendance
    if (pathname === '/api/attendance' && method === 'GET') {
      return (await getAttendanceSheet({
        date: params.get('date') || '',
        departmentId: params.get('departmentId'),
      })) as T;
    }
    if (
      (pathname === '/api/attendance/save' || pathname === '/api/attendance/batch') &&
      method === 'POST'
    ) {
      return (await saveAttendanceBatch(
        body as Parameters<typeof saveAttendanceBatch>[0],
      )) as T;
    }

    // Reports
    if (pathname === '/api/reports/daily' && method === 'GET') {
      return (await getDailyReport(params.get('date') || undefined)) as T;
    }
    if (pathname === '/api/reports/monthly' && method === 'GET') {
      const now = new Date();
      const year = Number(params.get('year')) || now.getFullYear();
      const month = Number(params.get('month')) || now.getMonth() + 1;
      const compareYear = Number(params.get('compareYear')) || (month === 1 ? year - 1 : year);
      const compareMonth = Number(params.get('compareMonth')) || (month === 1 ? 12 : month - 1);
      return (await getMonthlyReport({ year, month, compareYear, compareMonth })) as T;
    }
    if (pathname === '/api/reports/yearly' && method === 'GET') {
      const startYear = Number(params.get('startYear')) || new Date().getFullYear();
      return (await getYearlyReport(startYear)) as T;
    }

    // Backup & Restore
    if (pathname === '/api/backup/full' && method === 'GET') {
      return (await exportFullBackup()) as T;
    }
    const exportMatch = pathname.match(/^\/api\/backup\/export\/(employees|attendance|incentives)$/);
    if (exportMatch && method === 'GET') {
      return (await exportDataset(
        exportMatch[1] as 'employees' | 'attendance' | 'incentives',
      )) as T;
    }
    if (pathname === '/api/backup/restore' && method === 'POST') {
      return (await restoreFullBackup(body)) as T;
    }

    // Admins & Password Change
    if (pathname === '/api/admins' && method === 'GET') {
      return (await listAuthorizedAdmins()) as T;
    }
    if (pathname === '/api/auth/change-password' && method === 'POST') {
      await changeCurrentUserPassword(
        String(body.currentPassword || ''),
        String(body.newPassword || ''),
      );
      return { message: 'Password updated successfully.' } as T;
    }

    throw new ApiError(`Unsupported operation: ${method} ${pathname}`, 404);
  } catch (err) {
    throw toApiError(err);
  }
}
