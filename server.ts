import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { eq, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { users } from './src/db/schema.ts';
import {
  archiveEmployee,
  createEmployee,
  ensureBaseConfig,
  generateFullBackup,
  getAttendanceSheet,
  getDailyOverallReport,
  getDashboardData,
  getEmployeeProfile,
  getExportDataset,
  getMonthlyOverallReport,
  getPublicBootstrapStatus,
  getYearlyOverallReport,
  listEmployees,
  restoreFullBackup,
  saveAttendanceBatch,
  searchGlobal,
  updateEmployee,
  updateSettingsAndDepartments,
} from './src/db/service.ts';
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  hashResetToken,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  getReportingYearForDate,
  getTodayIsoDate,
  isValidIsoDate,
  validateBackupPayload,
  type AttendanceStatus,
} from './src/utils/attendanceLogic.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SAFE_LOGO_RE =
  /^(\/src\/assets\/images\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)|data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+)$/;

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // =========================================================================
  // PUBLIC AUTH & BOOTSTRAP ROUTES
  // =========================================================================

  app.get('/api/auth/bootstrap-status', async (_req, res) => {
    try {
      const status = await getPublicBootstrapStatus();
      res.json(status);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Service unavailable';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/auth/register-admin', async (req, res) => {
    try {
      const { name, email, password, rememberMe } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Administrator name must be at least 2 characters.' });
        return;
      }
      if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 8) {
        res.status(400).json({ error: 'Password must be at least 8 characters long.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const created = await db.transaction(async (tx) => {
        const countRows = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(users);
        if ((countRows[0]?.count ?? 0) > 0) {
          return null;
        }
        const [inserted] = await tx
          .insert(users)
          .values({
            uid: `local:${crypto.randomUUID()}`,
            email: normalizedEmail,
            name: name.trim(),
            passwordHash: hashPassword(password),
            role: 'admin',
            isActive: true,
          })
          .returning();
        return inserted;
      });

      if (!created) {
        res.status(403).json({
          error:
            'An administrator account already exists. Please sign in or ask an existing administrator to add you.',
        });
        return;
      }

      await ensureBaseConfig();
      const remember = rememberMe !== false;
      const token = createSessionToken(created.id, created.uid, created.email, remember);
      setSessionCookie(req, res, token, remember);
      res.status(201).json({
        user: {
          id: created.id,
          uid: created.uid,
          email: created.email,
          name: created.name,
          role: created.role,
          authProvider: 'password',
        },
        sessionToken: token,
      });
    } catch (error) {
      console.error('Register admin failed:', error);
      res.status(500).json({ error: 'Unable to create administrator account.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { email, password, rememberMe } = req.body ?? {};
      if (
        typeof email !== 'string' ||
        typeof password !== 'string' ||
        !email.trim() ||
        !password
      ) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (!user.isActive || user.role !== 'admin') {
        res.status(403).json({ error: 'This account is not authorized for administrator access.' });
        return;
      }

      await ensureBaseConfig();
      const remember = Boolean(rememberMe);
      const token = createSessionToken(user.id, user.uid, user.email, remember);
      setSessionCookie(req, res, token, remember);

      res.json({
        user: {
          id: user.id,
          uid: user.uid,
          email: user.email,
          name: user.name,
          role: user.role,
          authProvider: 'password',
        },
        sessionToken: token,
      });
    } catch (error) {
      console.error('Login failed:', error);
      res.status(500).json({ error: 'Sign-in failed. Please try again.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const { email } = req.body ?? {};
      if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (user && user.isActive && user.role === 'admin') {
        const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
        await db
          .update(users)
          .set({
            resetTokenHash: hashResetToken(rawCode),
            resetTokenExpiresAt: expiresAt,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id));

        console.info(
          `[Hotel Thavasi Auth] Password reset code generated for ${normalizedEmail}: ${rawCode} (expires in 15 minutes)`,
        );
      }

      // Non-enumerating response: never expose reset code or account existence publicly
      res.json({
        message:
          'If an authorized administrator account matches that email, a 15-minute password reset code has been generated in the server security log. You can also sign in with your authorized Google account to update your password.',
      });
    } catch (error) {
      console.error('Forgot password error:', error);
      res.status(500).json({ error: 'Unable to process password reset request.' });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const { email, resetCode, newPassword } = req.body ?? {};
      if (
        typeof email !== 'string' ||
        typeof resetCode !== 'string' ||
        typeof newPassword !== 'string'
      ) {
        res.status(400).json({ error: 'Email, reset code, and new password are required.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long.' });
        return;
      }

      const normalizedEmail = email.trim().toLowerCase();
      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);

      if (
        !user ||
        !user.resetTokenHash ||
        !user.resetTokenExpiresAt ||
        user.resetTokenExpiresAt.getTime() < Date.now()
      ) {
        res.status(400).json({ error: 'Reset code is invalid or has expired.' });
        return;
      }

      const incomingHash = hashResetToken(resetCode.trim().toUpperCase());
      const storedBuf = Buffer.from(user.resetTokenHash, 'hex');
      const incomingBuf = Buffer.from(incomingHash, 'hex');
      if (
        storedBuf.length !== incomingBuf.length ||
        !crypto.timingSafeEqual(storedBuf, incomingBuf)
      ) {
        res.status(400).json({ error: 'Reset code is invalid or has expired.' });
        return;
      }

      await db
        .update(users)
        .set({
          passwordHash: hashPassword(newPassword),
          resetTokenHash: null,
          resetTokenExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

      res.json({ message: 'Password updated successfully. You may now sign in.' });
    } catch (error) {
      console.error('Reset password error:', error);
      res.status(500).json({ error: 'Unable to reset password.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  // =========================================================================
  // PROTECTED ADMINISTRATOR ROUTES
  // =========================================================================

  app.get('/api/auth/session', (req: AuthRequest, res, next) => {
    const hasBearer = Boolean(
      req.headers.authorization && req.headers.authorization.startsWith('Bearer '),
    );
    const hasCookie = Boolean(
      req.headers.cookie && req.headers.cookie.includes('ht_admin_session='),
    );
    if (!hasBearer && !hasCookie) {
      res.json({ authenticated: false, user: null });
      return;
    }
    requireAuth(req, res, async () => {
      try {
        await ensureBaseConfig();
        res.json({ authenticated: true, user: req.adminUser });
      } catch (error) {
        console.error('Auth session error:', error);
        res.status(500).json({ error: 'Failed to load session.' });
      }
    });
    void next;
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      await ensureBaseConfig();
      res.json({ user: req.adminUser });
    } catch (error) {
      console.error('Auth me error:', error);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { currentPassword, newPassword } = req.body ?? {};
      if (typeof newPassword !== 'string' || newPassword.length < 8) {
        res.status(400).json({ error: 'New password must be at least 8 characters long.' });
        return;
      }

      const [dbUser] = await db
        .select()
        .from(users)
        .where(eq(users.id, req.adminUser!.id))
        .limit(1);

      if (!dbUser) {
        res.status(404).json({ error: 'Administrator account not found.' });
        return;
      }

      // If user already has a password and authenticated via password, verify current password
      if (dbUser.passwordHash && req.adminUser!.authProvider === 'password') {
        if (
          typeof currentPassword !== 'string' ||
          !verifyPassword(currentPassword, dbUser.passwordHash)
        ) {
          res.status(400).json({ error: 'Current password is incorrect.' });
          return;
        }
      }

      await db
        .update(users)
        .set({
          passwordHash: hashPassword(newPassword),
          resetTokenHash: null,
          resetTokenExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, dbUser.id));

      res.json({ message: 'Administrator password updated successfully.' });
    } catch (error) {
      console.error('Change password error:', error);
      res.status(500).json({ error: 'Failed to update password.' });
    }
  });

  app.get('/api/admins', requireAuth, async (_req, res) => {
    try {
      const rows = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        })
        .from(users);
      res.json({ admins: rows });
    } catch (error) {
      console.error('List admins error:', error);
      res.status(500).json({ error: 'Failed to load administrators.' });
    }
  });

  app.post('/api/admins', requireAuth, async (req, res) => {
    try {
      const { name, email, password } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Name must be at least 2 characters.' });
        return;
      }
      if (typeof email !== 'string' || !EMAIL_RE.test(email.trim())) {
        res.status(400).json({ error: 'Valid email is required.' });
        return;
      }
      if (password && (typeof password !== 'string' || password.length < 8)) {
        res.status(400).json({ error: 'Password must be at least 8 characters if provided.' });
        return;
      }
      const normalizedEmail = email.trim().toLowerCase();
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1);
      if (existing[0]) {
        res.status(409).json({ error: 'An administrator with this email already exists.' });
        return;
      }

      const [created] = await db
        .insert(users)
        .values({
          uid: `local:${crypto.randomUUID()}`,
          name: name.trim(),
          email: normalizedEmail,
          passwordHash: password ? hashPassword(password) : null,
          role: 'admin',
          isActive: true,
        })
        .returning({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          isActive: users.isActive,
          createdAt: users.createdAt,
        });

      res.status(201).json({ admin: created });
    } catch (error) {
      console.error('Add admin error:', error);
      res.status(500).json({ error: 'Failed to add administrator.' });
    }
  });

  // Dashboard
  app.get('/api/dashboard', requireAuth, async (req, res) => {
    try {
      const dateStr =
        typeof req.query.date === 'string' && isValidIsoDate(req.query.date)
          ? req.query.date
          : getTodayIsoDate();
      const data = await getDashboardData(dateStr);
      res.json(data);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load dashboard.',
      });
    }
  });

  // Settings & Departments
  app.get('/api/settings', requireAuth, async (_req, res) => {
    try {
      const config = await ensureBaseConfig();
      res.json(config);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load settings.',
      });
    }
  });

  app.put('/api/settings', requireAuth, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (
        body.hotelLogo !== undefined &&
        body.hotelLogo !== '' &&
        (typeof body.hotelLogo !== 'string' || !SAFE_LOGO_RE.test(body.hotelLogo))
      ) {
        res.status(400).json({
          error: 'Hotel logo must be a valid PNG, JPEG, or WebP image.',
        });
        return;
      }

      const updated = await updateSettingsAndDepartments({
        hotelName: typeof body.hotelName === 'string' ? body.hotelName : undefined,
        hotelLogo: typeof body.hotelLogo === 'string' ? body.hotelLogo : undefined,
        dailyIncentiveAmount:
          body.dailyIncentiveAmount !== undefined
            ? Number(body.dailyIncentiveAmount)
            : undefined,
        reportingYearStartMonth:
          body.reportingYearStartMonth !== undefined
            ? Number(body.reportingYearStartMonth)
            : undefined,
        reportingYearEndMonth:
          body.reportingYearEndMonth !== undefined
            ? Number(body.reportingYearEndMonth)
            : undefined,
        dateFormat: typeof body.dateFormat === 'string' ? body.dateFormat : undefined,
        currencySymbol:
          typeof body.currencySymbol === 'string' ? body.currencySymbol : undefined,
        departments: Array.isArray(body.departments) ? body.departments : undefined,
      });

      res.json(updated);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update settings.',
      });
    }
  });

  // Global Search
  app.get('/api/search', requireAuth, async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const results = await searchGlobal(q);
      res.json({ results });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Search failed.',
      });
    }
  });

  // Employees CRUD + Archive + Profile
  app.get('/api/employees', requireAuth, async (req, res) => {
    try {
      const departmentId =
        typeof req.query.departmentId === 'string' && req.query.departmentId
          ? Number(req.query.departmentId)
          : undefined;
      const status =
        typeof req.query.status === 'string' ? req.query.status : undefined;
      const search =
        typeof req.query.search === 'string' ? req.query.search : undefined;

      const list = await listEmployees({
        departmentId: Number.isFinite(departmentId) ? departmentId : undefined,
        status,
        search,
      });
      res.json({ employees: list });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load employees.',
      });
    }
  });

  app.post('/api/employees', requireAuth, async (req, res) => {
    try {
      const { name, mobile, departmentId, joiningDate, address, status } =
        req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2) {
        res.status(400).json({ error: 'Employee name must be at least 2 characters.' });
        return;
      }
      if (typeof mobile !== 'string' || !/^[0-9+\-\s]{7,18}$/.test(mobile.trim())) {
        res.status(400).json({ error: 'Please enter a valid mobile number.' });
        return;
      }
      const deptIdNum = Number(departmentId);
      if (!Number.isInteger(deptIdNum) || deptIdNum <= 0) {
        res.status(400).json({ error: 'Please select a valid department.' });
        return;
      }
      if (typeof joiningDate !== 'string' || !isValidIsoDate(joiningDate)) {
        res.status(400).json({ error: 'Please enter a valid joining date.' });
        return;
      }

      const employee = await createEmployee({
        name,
        mobile,
        departmentId: deptIdNum,
        joiningDate,
        address: typeof address === 'string' ? address : undefined,
        status: status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
      });
      res.status(201).json({ employee });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to create employee.',
      });
    }
  });

  app.put('/api/employees/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid employee ID.' });
        return;
      }
      const { name, mobile, departmentId, joiningDate, address, status } =
        req.body ?? {};
      if (name !== undefined && (typeof name !== 'string' || name.trim().length < 2)) {
        res.status(400).json({ error: 'Employee name must be at least 2 characters.' });
        return;
      }
      if (
        mobile !== undefined &&
        (typeof mobile !== 'string' || !/^[0-9+\-\s]{7,18}$/.test(mobile.trim()))
      ) {
        res.status(400).json({ error: 'Please enter a valid mobile number.' });
        return;
      }
      if (
        joiningDate !== undefined &&
        (typeof joiningDate !== 'string' || !isValidIsoDate(joiningDate))
      ) {
        res.status(400).json({ error: 'Invalid joining date.' });
        return;
      }

      const updated = await updateEmployee(id, {
        name,
        mobile,
        departmentId: departmentId !== undefined ? Number(departmentId) : undefined,
        joiningDate,
        address,
        status:
          status === 'ACTIVE' || status === 'INACTIVE' ? status : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      res.json({ employee: updated });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to update employee.',
      });
    }
  });

  // Soft delete / archive (preserves historical attendance and incentives)
  app.delete('/api/employees/:id', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid employee ID.' });
        return;
      }
      const archived = await archiveEmployee(id);
      if (!archived) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      res.json({
        employee: archived,
        message: 'Employee archived. Historical attendance and incentive records are preserved.',
      });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to archive employee.',
      });
    }
  });

  app.get('/api/employees/:id/profile', requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid employee ID.' });
        return;
      }
      const today = getTodayIsoDate();
      const [todayY, todayM] = today.split('-').map(Number);
      const { settings } = await ensureBaseConfig();

      const month = Number(req.query.month) || todayM;
      const year = Number(req.query.year) || todayY;
      const reportingYear =
        Number(req.query.reportingYear) ||
        getReportingYearForDate(today, settings.reportingYearStartMonth);

      const profile = await getEmployeeProfile(id, {
        month: Math.min(12, Math.max(1, month)),
        year,
        reportingYear,
      });
      if (!profile) {
        res.status(404).json({ error: 'Employee not found.' });
        return;
      }
      res.json(profile);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load employee profile.',
      });
    }
  });

  // Daily Attendance & ₹10 Incentives
  app.get('/api/attendance', requireAuth, async (req, res) => {
    try {
      const dateStr =
        typeof req.query.date === 'string' && isValidIsoDate(req.query.date)
          ? req.query.date
          : getTodayIsoDate();
      const departmentId =
        typeof req.query.departmentId === 'string' && req.query.departmentId
          ? Number(req.query.departmentId)
          : undefined;
      const sheet = await getAttendanceSheet(
        dateStr,
        Number.isFinite(departmentId) ? departmentId : undefined,
      );
      res.json(sheet);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to load attendance sheet.',
      });
    }
  });

  app.post('/api/attendance/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { date, records } = req.body ?? {};
      if (typeof date !== 'string' || !isValidIsoDate(date)) {
        res.status(400).json({ error: 'Valid attendance date (YYYY-MM-DD) is required.' });
        return;
      }
      if (!Array.isArray(records) || records.length === 0) {
        res.status(400).json({ error: 'At least one employee attendance record is required.' });
        return;
      }

      const validStatuses: AttendanceStatus[] = ['PRESENT', 'LEAVE', 'ABSENT'];
      const sanitized: Array<{
        employeeId: number;
        status: AttendanceStatus;
        notes?: string;
      }> = [];

      for (const r of records) {
        const empId = Number(r?.employeeId);
        const st = r?.status as AttendanceStatus;
        if (!Number.isInteger(empId) || empId <= 0 || !validStatuses.includes(st)) {
          res.status(400).json({ error: 'Invalid attendance payload.' });
          return;
        }
        sanitized.push({
          employeeId: empId,
          status: st,
          notes: typeof r?.notes === 'string' ? r.notes : undefined,
        });
      }

      const result = await saveAttendanceBatch({
        date,
        records: sanitized,
        markedByUserId: req.adminUser!.id,
      });

      res.json(result);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to save attendance.',
      });
    }
  });

  // Reports
  app.get('/api/reports/daily', requireAuth, async (req, res) => {
    try {
      const dateStr =
        typeof req.query.date === 'string' && isValidIsoDate(req.query.date)
          ? req.query.date
          : getTodayIsoDate();
      const report = await getDailyOverallReport(dateStr);
      res.json(report);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate daily report.',
      });
    }
  });

  app.get('/api/reports/monthly', requireAuth, async (req, res) => {
    try {
      const today = getTodayIsoDate();
      const [todayY, todayM] = today.split('-').map(Number);
      const year = Number(req.query.year) || todayY;
      const month = Math.min(12, Math.max(1, Number(req.query.month) || todayM));

      let defaultCmpMonth = month - 1;
      let defaultCmpYear = year;
      if (defaultCmpMonth < 1) {
        defaultCmpMonth = 12;
        defaultCmpYear -= 1;
      }

      const compareYear = Number(req.query.compareYear) || defaultCmpYear;
      const compareMonth = Math.min(
        12,
        Math.max(1, Number(req.query.compareMonth) || defaultCmpMonth),
      );

      const report = await getMonthlyOverallReport({
        year,
        month,
        compareYear,
        compareMonth,
      });
      res.json(report);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate monthly report.',
      });
    }
  });

  app.get('/api/reports/yearly', requireAuth, async (req, res) => {
    try {
      const { settings } = await ensureBaseConfig();
      const defaultStartYear = getReportingYearForDate(
        getTodayIsoDate(),
        settings.reportingYearStartMonth,
      );
      const startYear = Number(req.query.startYear) || defaultStartYear;
      const report = await getYearlyOverallReport(startYear);
      res.json(report);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate yearly report.',
      });
    }
  });

  // Backup & Restore
  app.get('/api/backup/full', requireAuth, async (_req, res) => {
    try {
      const backup = await generateFullBackup();
      res.json(backup);
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to generate backup.',
      });
    }
  });

  app.get('/api/backup/export/:dataset', requireAuth, async (req, res) => {
    try {
      const ds = req.params.dataset;
      if (ds !== 'employees' && ds !== 'attendance' && ds !== 'incentives') {
        res.status(400).json({ error: 'Invalid export dataset requested.' });
        return;
      }
      const rows = await getExportDataset(ds);
      res.json({ dataset: ds, rows });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to export dataset.',
      });
    }
  });

  app.post('/api/backup/restore', requireAuth, async (req: AuthRequest, res) => {
    try {
      const validation = validateBackupPayload(req.body);
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }
      const summary = await restoreFullBackup(req.body, req.adminUser!.id);
      res.json({
        message: 'Database backup restored successfully.',
        summary,
      });
    } catch (error: unknown) {
      res.status(500).json({
        error: error instanceof Error ? error.message : 'Failed to restore backup.',
      });
    }
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE OR PRODUCTION STATIC SERVING
  // =========================================================================

  if (process.env['NODE_ENV'] !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env['PORT']) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.info(`Hotel Thavasi Attendance System listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
