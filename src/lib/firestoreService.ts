import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AdminUser,
  AppSettings,
  AttendanceSheetPayload,
  AttendanceSheetRow,
  DailyReportPayload,
  DashboardPayload,
  DepartmentItem,
  EmployeeProfilePayload,
  EmployeeRow,
  GlobalSearchResult,
  MonthlyReportPayload,
  MonthSnapshot,
  YearlyReportPayload,
  YearlySnapshot,
} from '../types/app';
import {
  aggregateAttendanceRecords,
  computeIncentiveTransition,
  DEFAULT_DEPARTMENTS,
  generateEmployeeCode,
  getMonthDateRange,
  getReportingYearBounds,
  getReportingYearForDate,
  getTodayIsoDate,
  isValidIsoDate,
  validateBackupPayload,
  type AttendanceStatus,
  type EmployeeStatus,
} from '../utils/attendanceLogic';

const PRIMARY_ADMIN_EMAIL = 'venkatpradeep993@gmail.com';
const DEFAULT_LOGO =
  '/assets/aistudio/Gemini_Generated_Image_91st0d91st0d91st_9fff1c20.png';
const LEGACY_DEFAULT_LOGOS = new Set([
  '/images/hotel-thavasi-emblem.jpg',
  '/src/assets/images/hotel_thavasi_emblem_1797277740510.jpg',
]);
const QUERY_LIMIT = 5000;

interface FirestoreDepartmentDoc {
  ownerId: string;
  numericId: number;
  code: string;
  name: string;
  displayOrder: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface FirestoreEmployeeDoc {
  ownerId: string;
  numericId: number;
  employeeCode: string;
  name: string;
  mobile: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  joiningDate: string;
  address: string;
  status: EmployeeStatus;
  archivedAt: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface FirestoreAttendanceDoc {
  ownerId: string;
  numericId: number;
  employeeId: number;
  employeeDocId: string;
  employeeCode: string;
  employeeName: string;
  departmentId: number;
  departmentName: string;
  attendanceDate: string;
  status: AttendanceStatus;
  notes: string;
  incentiveAmount: number;
  rateApplied: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface FirestoreIncentiveDoc {
  ownerId: string;
  employeeId: number;
  employeeDocId: string;
  employeeCode: string;
  attendanceDocId: string;
  incentiveDate: string;
  amount: number;
  rateApplied: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

interface FirestoreSettingsDoc {
  ownerId: string;
  hotelName: string;
  hotelLogo: string;
  dailyIncentiveAmount: number;
  reportingYearStartMonth: number;
  reportingYearEndMonth: number;
  dateFormat: string;
  currencySymbol: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

function requireVerifiedUid(): string {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Authentication required. Please sign in.');
  }
  if (!user.emailVerified) {
    throw new Error('Please verify your email address before accessing hotel records.');
  }
  return user.uid;
}

function sanitizeStr(val: string, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function makeNumericAttendanceId(employeeId: number, dateStr: string): number {
  const compactDate = Number(dateStr.replace(/-/g, '')) || 20260101;
  return Math.min(99999999, (employeeId * 100000 + (compactDate % 100000)) % 99999999 + 1);
}

async function fetchOwnerDepartments(uid: string): Promise<DepartmentItem[]> {
  const path = 'departments';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(50)),
    );
    const items: DepartmentItem[] = snap.docs.map((d) => {
      const data = d.data() as FirestoreDepartmentDoc;
      return {
        id: data.numericId,
        code: data.code,
        name: data.name,
        displayOrder: data.displayOrder,
      };
    });
    return items.sort((a, b) => a.displayOrder - b.displayOrder || a.id - b.id);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchOwnerSettings(uid: string): Promise<AppSettings> {
  const path = `settings/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'settings', uid));
    if (!snap.exists()) {
      const now = serverTimestamp();
      const defaults = {
        ownerId: uid,
        hotelName: 'HOTEL THAVASI',
        hotelLogo: DEFAULT_LOGO,
        dailyIncentiveAmount: 10,
        reportingYearStartMonth: 11,
        reportingYearEndMonth: 10,
        dateFormat: 'DD-MM-YYYY',
        currencySymbol: '₹',
        createdAt: now,
        updatedAt: now,
      };
      await setDoc(doc(db, 'settings', uid), defaults);
      return {
        id: 1,
        hotelName: defaults.hotelName,
        hotelLogo: defaults.hotelLogo,
        dailyIncentiveAmount: defaults.dailyIncentiveAmount,
        reportingYearStartMonth: defaults.reportingYearStartMonth,
        reportingYearEndMonth: defaults.reportingYearEndMonth,
        dateFormat: defaults.dateFormat,
        currencySymbol: defaults.currencySymbol,
      };
    }
    const data = snap.data() as FirestoreSettingsDoc;
    const resolvedLogo =
      !data.hotelLogo || LEGACY_DEFAULT_LOGOS.has(data.hotelLogo)
        ? DEFAULT_LOGO
        : data.hotelLogo;
    return {
      id: 1,
      hotelName: data.hotelName,
      hotelLogo: resolvedLogo,
      dailyIncentiveAmount: Number(data.dailyIncentiveAmount) || 0,
      reportingYearStartMonth: Number(data.reportingYearStartMonth) || 11,
      reportingYearEndMonth: Number(data.reportingYearEndMonth) || 10,
      dateFormat: data.dateFormat || 'DD-MM-YYYY',
      currencySymbol: data.currencySymbol || '₹',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

async function fetchOwnerEmployees(uid: string): Promise<Array<FirestoreEmployeeDoc & { docId: string }>> {
  const path = 'employees';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(QUERY_LIMIT)),
    );
    return snap.docs
      .map((d) => ({ ...(d.data() as FirestoreEmployeeDoc), docId: d.id }))
      .sort((a, b) => a.numericId - b.numericId);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchOwnerAttendance(uid: string): Promise<Array<FirestoreAttendanceDoc & { docId: string }>> {
  const path = 'attendance';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(QUERY_LIMIT)),
    );
    return snap.docs.map((d) => ({
      ...(d.data() as FirestoreAttendanceDoc),
      docId: d.id,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

async function fetchOwnerIncentives(uid: string): Promise<Array<FirestoreIncentiveDoc & { docId: string }>> {
  const path = 'incentives';
  try {
    const snap = await getDocs(
      query(collection(db, path), where('ownerId', '==', uid), limit(QUERY_LIMIT)),
    );
    return snap.docs.map((d) => ({
      ...(d.data() as FirestoreIncentiveDoc),
      docId: d.id,
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function ensureUserWorkspace(firebaseUser: User): Promise<{
  user: AdminUser;
  settings: AppSettings;
  departments: DepartmentItem[];
}> {
  const uid = firebaseUser.uid;
  const email = (firebaseUser.email || '').toLowerCase();
  const isPrimaryAdmin = email === PRIMARY_ADMIN_EMAIL;
  const isGoogle = firebaseUser.providerData.some((p) => p.providerId === 'google.com');
  const displayName = sanitizeStr(
    firebaseUser.displayName || email.split('@')[0] || 'Hotel Manager',
    120,
  );
  const photoURL = sanitizeStr(firebaseUser.photoURL || '', 500);

  // 1. Ensure user profile in /users/{uid}
  const userPath = `users/${uid}`;
  let resolvedRole = isPrimaryAdmin ? 'admin' : 'manager';
  try {
    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      await setDoc(userRef, {
        uid,
        name: displayName,
        email,
        photoURL,
        role: resolvedRole,
        authProvider: isGoogle ? 'google' : 'password',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = existingSnap.data();
      resolvedRole = String(existingData.role || resolvedRole);
      if (
        existingData.name !== displayName ||
        existingData.photoURL !== photoURL ||
        existingData.email !== email
      ) {
        await updateDoc(userRef, {
          name: displayName,
          email,
          photoURL,
          authProvider: isGoogle ? 'google' : 'password',
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  // 2. Ensure settings exist
  const settings = await fetchOwnerSettings(uid);

  // 3. Ensure all 7 default departments exist
  let departments = await fetchOwnerDepartments(uid);
  if (departments.length === 0) {
    const batch = writeBatch(db);
    DEFAULT_DEPARTMENTS.forEach((dept, idx) => {
      const docId = `${uid}_${dept.code}`;
      batch.set(doc(db, 'departments', docId), {
        ownerId: uid,
        numericId: idx + 1,
        code: dept.code,
        name: dept.name,
        displayOrder: dept.displayOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'departments');
    }
    departments = await fetchOwnerDepartments(uid);
  }

  return {
    user: {
      id: 1,
      uid,
      email,
      name: displayName,
      photoURL: photoURL || undefined,
      role: resolvedRole,
      authProvider: isGoogle ? 'google' : 'password',
      emailVerified: firebaseUser.emailVerified,
    },
    settings,
    departments,
  };
}

export async function getSettingsAndDepartments(): Promise<{
  settings: AppSettings;
  departments: DepartmentItem[];
}> {
  const uid = requireVerifiedUid();
  const [settings, departments] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
  ]);
  return { settings, departments };
}

export async function updateSettingsAndDepartments(payload: {
  hotelName?: string;
  hotelLogo?: string;
  dailyIncentiveAmount?: number;
  reportingYearStartMonth?: number;
  reportingYearEndMonth?: number;
  dateFormat?: string;
  currencySymbol?: string;
  departments?: Array<{ id: number; name: string }>;
}): Promise<{ settings: AppSettings; departments: DepartmentItem[] }> {
  const uid = requireVerifiedUid();
  const currentSettings = await fetchOwnerSettings(uid);
  const currentDepts = await fetchOwnerDepartments(uid);

  const safeLogo =
    payload.hotelLogo && payload.hotelLogo.length <= 500
      ? payload.hotelLogo.trim()
      : currentSettings.hotelLogo || DEFAULT_LOGO;

  const startMonth = Math.min(
    12,
    Math.max(1, Math.floor(Number(payload.reportingYearStartMonth ?? currentSettings.reportingYearStartMonth))),
  );
  const endMonth = startMonth === 1 ? 12 : startMonth - 1;
  const validFormats = ['DD-MM-YYYY', 'YYYY-MM-DD', 'DD MMM YYYY'];
  const dateFormat = validFormats.includes(String(payload.dateFormat))
    ? String(payload.dateFormat)
    : currentSettings.dateFormat;

  const settingsRef = doc(db, 'settings', uid);
  try {
    await updateDoc(settingsRef, {
      hotelName: sanitizeStr(payload.hotelName || currentSettings.hotelName, 120) || 'HOTEL THAVASI',
      hotelLogo: safeLogo,
      dailyIncentiveAmount: Math.min(
        10000,
        Math.max(0, Math.floor(Number(payload.dailyIncentiveAmount ?? currentSettings.dailyIncentiveAmount))),
      ),
      reportingYearStartMonth: startMonth,
      reportingYearEndMonth: endMonth,
      dateFormat,
      currencySymbol: sanitizeStr(payload.currencySymbol || currentSettings.currencySymbol, 8) || '₹',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `settings/${uid}`);
  }

  if (Array.isArray(payload.departments) && payload.departments.length > 0) {
    const batch = writeBatch(db);
    let hasChanges = false;
    const deptById = new Map(currentDepts.map((d) => [d.id, d]));
    for (const edit of payload.departments) {
      const existing = deptById.get(Number(edit.id));
      const trimmed = sanitizeStr(edit.name, 80);
      if (existing && trimmed && trimmed !== existing.name) {
        batch.update(doc(db, 'departments', `${uid}_${existing.code}`), {
          name: trimmed,
          updatedAt: serverTimestamp(),
        });
        hasChanges = true;
      }
    }
    if (hasChanges) {
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, 'departments');
      }
    }
  }

  return getSettingsAndDepartments();
}

export async function getDashboardData(dateStr?: string): Promise<DashboardPayload> {
  const uid = requireVerifiedUid();
  const targetDate = dateStr && isValidIsoDate(dateStr) ? dateStr : getTodayIsoDate();
  const [settings, departments, employees, attendance] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  const [y, m] = targetDate.split('-').map(Number);
  const monthRange = getMonthDateRange(y, m);
  const startYear = getReportingYearForDate(targetDate, settings.reportingYearStartMonth);
  const yearBounds = getReportingYearBounds(startYear, settings.reportingYearStartMonth);

  const activeEmployees = employees.filter((e) => e.status === 'ACTIVE');
  const archivedCount = employees.length - activeEmployees.length;

  let todayPresent = 0;
  let todayLeave = 0;
  let todayAbsent = 0;
  let todayIncentive = 0;

  let currentMonthPresent = 0;
  let currentMonthLeave = 0;
  let currentMonthAbsent = 0;
  let currentMonthIncentive = 0;
  let totalYearlyIncentive = 0;

  const todayByEmp = new Map<number, FirestoreAttendanceDoc>();
  const monthBuckets = new Map(
    yearBounds.months.map((slot) => [
      slot.key,
      {
        key: slot.key,
        shortLabel: slot.shortLabel,
        present: 0,
        leave: 0,
        absent: 0,
        incentive: 0,
      },
    ]),
  );

  for (const rec of attendance) {
    const inc = rec.status === 'PRESENT' ? Number(rec.incentiveAmount) || 0 : 0;

    if (rec.attendanceDate === targetDate) {
      todayByEmp.set(rec.employeeId, rec);
      if (rec.status === 'PRESENT') {
        todayPresent += 1;
        todayIncentive += inc;
      } else if (rec.status === 'LEAVE') {
        todayLeave += 1;
      } else if (rec.status === 'ABSENT') {
        todayAbsent += 1;
      }
    }

    if (rec.attendanceDate >= monthRange.startDate && rec.attendanceDate <= monthRange.endDate) {
      if (rec.status === 'PRESENT') {
        currentMonthPresent += 1;
        currentMonthIncentive += inc;
      } else if (rec.status === 'LEAVE') {
        currentMonthLeave += 1;
      } else if (rec.status === 'ABSENT') {
        currentMonthAbsent += 1;
      }
    }

    if (rec.attendanceDate >= yearBounds.startDate && rec.attendanceDate <= yearBounds.endDate) {
      if (rec.status === 'PRESENT') {
        totalYearlyIncentive += inc;
      }
      const ymKey = rec.attendanceDate.slice(0, 7);
      const bucket = monthBuckets.get(ymKey);
      if (bucket) {
        if (rec.status === 'PRESENT') {
          bucket.present += 1;
          bucket.incentive += inc;
        } else if (rec.status === 'LEAVE') {
          bucket.leave += 1;
        } else if (rec.status === 'ABSENT') {
          bucket.absent += 1;
        }
      }
    }
  }

  const departmentCards = departments.map((dept) => {
    const deptActiveEmps = activeEmployees.filter((e) => e.departmentId === dept.id);
    const deptAllEmpIds = new Set(
      employees.filter((e) => e.departmentId === dept.id).map((e) => e.numericId),
    );
    let presentToday = 0;
    let leaveToday = 0;
    let absentToday = 0;
    let deptIncentive = 0;

    for (const [empId, rec] of todayByEmp.entries()) {
      if (!deptAllEmpIds.has(empId)) continue;
      if (rec.status === 'PRESENT') {
        presentToday += 1;
        deptIncentive += Number(rec.incentiveAmount) || 0;
      } else if (rec.status === 'LEAVE') {
        leaveToday += 1;
      } else if (rec.status === 'ABSENT') {
        absentToday += 1;
      }
    }

    const markedActive = deptActiveEmps.filter((e) => todayByEmp.has(e.numericId)).length;

    return {
      ...dept,
      totalEmployees: deptActiveEmps.length,
      presentToday,
      leaveToday,
      absentToday,
      unmarkedToday: Math.max(0, deptActiveEmps.length - markedActive),
      todayIncentive: deptIncentive,
    };
  });

  const recentActivity = [...attendance]
    .sort((a, b) => {
      const dateCmp = b.attendanceDate.localeCompare(a.attendanceDate);
      if (dateCmp !== 0) return dateCmp;
      const aMs = a.updatedAt?.toMillis?.() ?? 0;
      const bMs = b.updatedAt?.toMillis?.() ?? 0;
      return bMs - aMs;
    })
    .slice(0, 8)
    .map((r) => ({
      id: r.numericId,
      employeeId: r.employeeId,
      employeeCode: r.employeeCode,
      employeeName: r.employeeName,
      departmentName: r.departmentName,
      attendanceDate: r.attendanceDate,
      status: r.status,
      incentiveAmount: r.status === 'PRESENT' ? Number(r.incentiveAmount) || 0 : 0,
    }));

  return {
    date: targetDate,
    reportingYear: {
      startYear: yearBounds.startYear,
      shortLabel: yearBounds.shortLabel,
      label: yearBounds.label,
    },
    summary: {
      totalEmployees: activeEmployees.length,
      archivedEmployees: archivedCount,
      todayPresent,
      todayLeave,
      todayAbsent,
      todayIncentive,
      currentMonthPresent,
      currentMonthLeave,
      currentMonthAbsent,
      currentMonthIncentive,
      totalYearlyIncentive,
    },
    departments: departmentCards,
    monthlyChart: Array.from(monthBuckets.values()),
    recentActivity,
  };
}

export async function searchEmployees(q: string): Promise<{ results: GlobalSearchResult[] }> {
  const uid = requireVerifiedUid();
  const term = q.trim().toLowerCase();
  if (!term) return { results: [] };
  const [employees, departments] = await Promise.all([
    fetchOwnerEmployees(uid),
    fetchOwnerDepartments(uid),
  ]);
  const deptNameById = new Map(departments.map((d) => [d.id, d.name]));

  const results = employees
    .filter((e) => {
      const deptName = (deptNameById.get(e.departmentId) || e.departmentName).toLowerCase();
      return (
        e.name.toLowerCase().includes(term) ||
        e.employeeCode.toLowerCase().includes(term) ||
        e.mobile.toLowerCase().includes(term) ||
        deptName.includes(term)
      );
    })
    .slice(0, 12)
    .map((e) => ({
      id: e.numericId,
      employeeCode: e.employeeCode,
      name: e.name,
      mobile: e.mobile,
      departmentId: e.departmentId,
      departmentName: deptNameById.get(e.departmentId) || e.departmentName,
      status: e.status,
    }));

  return { results };
}

export async function listEmployees(params: {
  departmentId?: string | null;
  status?: string | null;
  search?: string | null;
}): Promise<{ employees: EmployeeRow[] }> {
  const uid = requireVerifiedUid();
  const [employees, departments, attendance] = await Promise.all([
    fetchOwnerEmployees(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerAttendance(uid),
  ]);

  const deptById = new Map(departments.map((d) => [d.id, d]));
  const statsByEmp = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();
  for (const a of attendance) {
    const cur = statsByEmp.get(a.employeeId) || {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    if (a.status === 'PRESENT') {
      cur.present += 1;
      cur.incentive += Number(a.incentiveAmount) || 0;
    } else if (a.status === 'LEAVE') {
      cur.leave += 1;
    } else if (a.status === 'ABSENT') {
      cur.absent += 1;
    }
    statsByEmp.set(a.employeeId, cur);
  }

  let filtered = employees;
  if (params.departmentId) {
    const dId = Number(params.departmentId);
    if (Number.isFinite(dId) && dId > 0) {
      filtered = filtered.filter((e) => e.departmentId === dId);
    }
  }
  if (params.status === 'ACTIVE' || params.status === 'INACTIVE') {
    filtered = filtered.filter((e) => e.status === params.status);
  }
  if (params.search && params.search.trim()) {
    const term = params.search.trim().toLowerCase();
    filtered = filtered.filter((e) => {
      const deptName = (deptById.get(e.departmentId)?.name || e.departmentName).toLowerCase();
      return (
        e.name.toLowerCase().includes(term) ||
        e.employeeCode.toLowerCase().includes(term) ||
        e.mobile.toLowerCase().includes(term) ||
        deptName.includes(term)
      );
    });
  }

  const rows: EmployeeRow[] = filtered.map((e) => {
    const dept = deptById.get(e.departmentId);
    const st = statsByEmp.get(e.numericId) || {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    return {
      id: e.numericId,
      employeeCode: e.employeeCode,
      name: e.name,
      mobile: e.mobile,
      departmentId: e.departmentId,
      departmentCode: dept?.code || e.departmentCode,
      departmentName: dept?.name || e.departmentName,
      joiningDate: e.joiningDate,
      address: e.address || null,
      status: e.status,
      archivedAt: e.archivedAt || null,
      totalPresentDays: st.present,
      totalLeaveDays: st.leave,
      totalAbsentDays: st.absent,
      totalIncentiveEarned: st.incentive,
    };
  });

  return { employees: rows };
}

export async function createEmployee(payload: {
  name: string;
  mobile: string;
  departmentId: number;
  joiningDate: string;
  address?: string;
  status?: EmployeeStatus;
}): Promise<{ employee: EmployeeRow }> {
  const uid = requireVerifiedUid();
  const [departments, existingEmployees] = await Promise.all([
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
  ]);

  const dept = departments.find((d) => d.id === Number(payload.departmentId));
  if (!dept) {
    throw new Error('Selected department does not exist.');
  }

  const name = sanitizeStr(payload.name, 120);
  const mobile = sanitizeStr(payload.mobile, 20);
  const joiningDate = isValidIsoDate(payload.joiningDate)
    ? payload.joiningDate
    : getTodayIsoDate();
  const address = sanitizeStr(payload.address || '', 300);
  const status: EmployeeStatus = payload.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

  if (name.length < 2) throw new Error('Employee name must be at least 2 characters.');
  if (!/^[0-9+\-\s]{7,20}$/.test(mobile)) {
    throw new Error('Please enter a valid mobile number.');
  }

  const employeeCode = generateEmployeeCode(
    dept.code,
    existingEmployees.map((e) => e.employeeCode),
  );
  const nextNumericId =
    existingEmployees.reduce((max, e) => Math.max(max, e.numericId), 0) + 1;
  const docId = `${uid}_${employeeCode}`;
  const archivedAt = status === 'INACTIVE' ? new Date().toISOString() : '';

  try {
    await setDoc(doc(db, 'employees', docId), {
      ownerId: uid,
      numericId: nextNumericId,
      employeeCode,
      name,
      mobile,
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      joiningDate,
      address,
      status,
      archivedAt,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `employees/${docId}`);
  }

  return {
    employee: {
      id: nextNumericId,
      employeeCode,
      name,
      mobile,
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      joiningDate,
      address: address || null,
      status,
      archivedAt: archivedAt || null,
      totalPresentDays: 0,
      totalLeaveDays: 0,
      totalAbsentDays: 0,
      totalIncentiveEarned: 0,
    },
  };
}

export async function updateEmployee(
  employeeNumericId: number,
  payload: Partial<{
    name: string;
    mobile: string;
    departmentId: number;
    joiningDate: string;
    address: string;
    status: EmployeeStatus;
  }>,
): Promise<{ employee: EmployeeRow }> {
  const uid = requireVerifiedUid();
  const [departments, employees] = await Promise.all([
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
  ]);
  const existing = employees.find((e) => e.numericId === employeeNumericId);
  if (!existing) throw new Error('Employee record not found.');

  const deptId =
    payload.departmentId !== undefined
      ? Number(payload.departmentId)
      : existing.departmentId;
  const dept = departments.find((d) => d.id === deptId);
  if (!dept) throw new Error('Selected department does not exist.');

  const nextName =
    payload.name !== undefined ? sanitizeStr(payload.name, 120) : existing.name;
  const nextMobile =
    payload.mobile !== undefined ? sanitizeStr(payload.mobile, 20) : existing.mobile;
  const nextJoiningDate =
    payload.joiningDate && isValidIsoDate(payload.joiningDate)
      ? payload.joiningDate
      : existing.joiningDate;
  const nextAddress =
    payload.address !== undefined ? sanitizeStr(payload.address, 300) : existing.address;
  const nextStatus: EmployeeStatus =
    payload.status === 'INACTIVE' || payload.status === 'ACTIVE'
      ? payload.status
      : existing.status;
  const nextArchivedAt =
    nextStatus === 'INACTIVE'
      ? existing.archivedAt || new Date().toISOString()
      : '';

  if (nextName.length < 2) throw new Error('Employee name must be at least 2 characters.');
  if (!/^[0-9+\-\s]{7,20}$/.test(nextMobile)) {
    throw new Error('Please enter a valid mobile number.');
  }

  try {
    await updateDoc(doc(db, 'employees', existing.docId), {
      name: nextName,
      mobile: nextMobile,
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      joiningDate: nextJoiningDate,
      address: nextAddress,
      status: nextStatus,
      archivedAt: nextArchivedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employees/${existing.docId}`);
  }

  return {
    employee: {
      id: existing.numericId,
      employeeCode: existing.employeeCode,
      name: nextName,
      mobile: nextMobile,
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      joiningDate: nextJoiningDate,
      address: nextAddress || null,
      status: nextStatus,
      archivedAt: nextArchivedAt || null,
    },
  };
}

export async function archiveEmployee(employeeNumericId: number): Promise<{ message: string }> {
  await updateEmployee(employeeNumericId, { status: 'INACTIVE' });
  return { message: 'Employee marked inactive; historical records preserved.' };
}

export async function getAttendanceSheet(params: {
  date: string;
  departmentId?: string | null;
}): Promise<AttendanceSheetPayload> {
  const uid = requireVerifiedUid();
  const targetDate = isValidIsoDate(params.date) ? params.date : getTodayIsoDate();
  const [settings, departments, employees, attendance] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  const deptById = new Map(departments.map((d) => [d.id, d]));
  const dateAttendanceByEmp = new Map(
    attendance
      .filter((a) => a.attendanceDate === targetDate)
      .map((a) => [a.employeeId, a]),
  );

  const filterDeptId = params.departmentId ? Number(params.departmentId) : null;

  const rows: AttendanceSheetRow[] = employees
    .filter((e) => {
      if (filterDeptId && e.departmentId !== filterDeptId) return false;
      return e.status === 'ACTIVE' || dateAttendanceByEmp.has(e.numericId);
    })
    .map((e) => {
      const dept = deptById.get(e.departmentId);
      const rec = dateAttendanceByEmp.get(e.numericId);
      return {
        employeeId: e.numericId,
        employeeCode: e.employeeCode,
        name: e.name,
        mobile: e.mobile,
        departmentId: e.departmentId,
        departmentCode: dept?.code || e.departmentCode,
        departmentName: dept?.name || e.departmentName,
        employeeStatus: e.status,
        attendanceId: rec ? rec.numericId : null,
        status: rec ? rec.status : null,
        notes: rec ? rec.notes : '',
        incentiveAmount: rec && rec.status === 'PRESENT' ? rec.incentiveAmount : 0,
        rateApplied: rec && rec.status === 'PRESENT' ? rec.rateApplied : null,
      };
    });

  return {
    date: targetDate,
    dailyIncentiveAmount: settings.dailyIncentiveAmount,
    rows,
  };
}

export async function saveAttendanceBatch(payload: {
  date: string;
  records: Array<{
    employeeId: number;
    status: AttendanceStatus;
    notes?: string;
  }>;
}): Promise<{ savedCount: number; totalIncentive: number }> {
  const uid = requireVerifiedUid();
  if (!isValidIsoDate(payload.date)) {
    throw new Error('Invalid attendance date.');
  }
  if (!Array.isArray(payload.records) || payload.records.length === 0) {
    throw new Error('No attendance records provided.');
  }

  const [settings, departments, employees, allAttendance] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  const deptById = new Map(departments.map((d) => [d.id, d]));
  const empById = new Map(employees.map((e) => [e.numericId, e]));
  const existingAttByEmp = new Map(
    allAttendance
      .filter((a) => a.attendanceDate === payload.date)
      .map((a) => [a.employeeId, a]),
  );

  // Deduplicate incoming records by employeeId so only 1 record per employee per date is ever written
  const uniqueRecords = new Map<
    number,
    { employeeId: number; status: AttendanceStatus; notes: string }
  >();
  for (const r of payload.records) {
    if (!['PRESENT', 'LEAVE', 'ABSENT'].includes(r.status)) continue;
    uniqueRecords.set(Number(r.employeeId), {
      employeeId: Number(r.employeeId),
      status: r.status,
      notes: sanitizeStr(r.notes || '', 300),
    });
  }

  let savedCount = 0;
  let totalIncentive = 0;

  const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

  for (const rec of uniqueRecords.values()) {
    const emp = empById.get(rec.employeeId);
    if (!emp) continue;

    const deptName = deptById.get(emp.departmentId)?.name || emp.departmentName;
    const prev = existingAttByEmp.get(emp.numericId);
    const transition = computeIncentiveTransition({
      previousStatus: prev ? prev.status : null,
      newStatus: rec.status,
      existingRateApplied: prev && prev.status === 'PRESENT' ? prev.rateApplied : null,
      currentDailyRate: settings.dailyIncentiveAmount,
    });

    const attDocId = `${uid}_${emp.employeeCode}_${payload.date}`;
    const incDocId = `${uid}_${emp.employeeCode}_${payload.date}`;
    const attRef = doc(db, 'attendance', attDocId);
    const incRef = doc(db, 'incentives', incDocId);

    const nextAmount = rec.status === 'PRESENT' ? transition.amount : 0;
    const nextRate = rec.status === 'PRESENT' ? transition.rateApplied : 0;

    if (prev) {
      ops.push((batch) =>
        batch.update(attRef, {
          status: rec.status,
          notes: rec.notes,
          incentiveAmount: nextAmount,
          rateApplied: nextRate,
          employeeName: emp.name,
          departmentId: emp.departmentId,
          departmentName: deptName,
          updatedAt: serverTimestamp(),
        }),
      );
    } else {
      ops.push((batch) =>
        batch.set(attRef, {
          ownerId: uid,
          numericId: makeNumericAttendanceId(emp.numericId, payload.date),
          employeeId: emp.numericId,
          employeeDocId: emp.docId,
          employeeCode: emp.employeeCode,
          employeeName: emp.name,
          departmentId: emp.departmentId,
          departmentName: deptName,
          attendanceDate: payload.date,
          status: rec.status,
          notes: rec.notes,
          incentiveAmount: nextAmount,
          rateApplied: nextRate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    }

    if (transition.action === 'INSERT') {
      ops.push((batch) =>
        batch.set(incRef, {
          ownerId: uid,
          employeeId: emp.numericId,
          employeeDocId: emp.docId,
          employeeCode: emp.employeeCode,
          attendanceDocId: attDocId,
          incentiveDate: payload.date,
          amount: transition.amount,
          rateApplied: transition.rateApplied,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
    } else if (transition.action === 'DELETE') {
      ops.push((batch) => batch.delete(incRef));
    }

    savedCount += 1;
    totalIncentive += nextAmount;
  }

  // Commit in chunks safely under Firestore's 500-op batch ceiling
  const CHUNK_SIZE = 350;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const fn of ops.slice(i, i + CHUNK_SIZE)) {
        fn(batch);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'attendance');
  }

  return { savedCount, totalIncentive };
}

export async function getEmployeeProfile(
  employeeNumericId: number,
  params: { month?: number; year?: number; reportingYear?: number },
): Promise<EmployeeProfilePayload> {
  const uid = requireVerifiedUid();
  const [settings, departments, employees, allAttendance] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  const emp = employees.find((e) => e.numericId === employeeNumericId);
  if (!emp) throw new Error('Employee not found.');

  const dept = departments.find((d) => d.id === emp.departmentId);
  const empAtt = allAttendance
    .filter((a) => a.employeeId === emp.numericId)
    .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate));

  const today = getTodayIsoDate();
  const [todayY, todayM] = today.split('-').map(Number);
  const selYear = params.year || todayY;
  const selMonth = params.month || todayM;
  const selReportingYear =
    params.reportingYear ||
    getReportingYearForDate(today, settings.reportingYearStartMonth);

  const lifetimeSummary = aggregateAttendanceRecords(
    empAtt.map((a) => ({
      attendanceDate: a.attendanceDate,
      status: a.status,
      incentiveAmount: a.status === 'PRESENT' ? a.incentiveAmount : 0,
    })),
  );

  const monthRange = getMonthDateRange(selYear, selMonth);
  const monthRecs = empAtt
    .filter(
      (a) =>
        a.attendanceDate >= monthRange.startDate &&
        a.attendanceDate <= monthRange.endDate,
    )
    .sort((a, b) => a.attendanceDate.localeCompare(b.attendanceDate));

  const monthSummary = aggregateAttendanceRecords(
    monthRecs.map((a) => ({
      attendanceDate: a.attendanceDate,
      status: a.status,
      incentiveAmount: a.status === 'PRESENT' ? a.incentiveAmount : 0,
    })),
  );

  const yearBounds = getReportingYearBounds(
    selReportingYear,
    settings.reportingYearStartMonth,
  );
  const yearRecs = empAtt.filter(
    (a) =>
      a.attendanceDate >= yearBounds.startDate &&
      a.attendanceDate <= yearBounds.endDate,
  );
  const yearSummary = aggregateAttendanceRecords(
    yearRecs.map((a) => ({
      attendanceDate: a.attendanceDate,
      status: a.status,
      incentiveAmount: a.status === 'PRESENT' ? a.incentiveAmount : 0,
    })),
  );

  const monthsBreakdown = yearBounds.months.map((slot) => {
    const slotRecs = yearRecs.filter(
      (a) => a.attendanceDate >= slot.startDate && a.attendanceDate <= slot.endDate,
    );
    const agg = aggregateAttendanceRecords(
      slotRecs.map((a) => ({
        attendanceDate: a.attendanceDate,
        status: a.status,
        incentiveAmount: a.status === 'PRESENT' ? a.incentiveAmount : 0,
      })),
    );
    return {
      year: slot.year,
      month: slot.month,
      key: slot.key,
      monthName: slot.monthName,
      fullLabel: slot.fullLabel,
      shortLabel: slot.shortLabel,
      presentDays: agg.presentDays,
      leaveDays: agg.leaveDays,
      absentDays: agg.absentDays,
      incentiveAmount: agg.totalIncentive,
    };
  });

  const availableYearsSet = new Set<number>([
    getReportingYearForDate(today, settings.reportingYearStartMonth),
    selReportingYear,
  ]);
  for (const a of empAtt) {
    availableYearsSet.add(
      getReportingYearForDate(a.attendanceDate, settings.reportingYearStartMonth),
    );
  }

  return {
    employee: {
      id: emp.numericId,
      employeeCode: emp.employeeCode,
      name: emp.name,
      mobile: emp.mobile,
      departmentId: emp.departmentId,
      departmentCode: dept?.code || emp.departmentCode,
      departmentName: dept?.name || emp.departmentName,
      joiningDate: emp.joiningDate,
      address: emp.address || null,
      status: emp.status,
      archivedAt: emp.archivedAt || null,
    },
    dailyIncentiveRate: settings.dailyIncentiveAmount,
    lifetimeSummary,
    selectedMonth: {
      year: selYear,
      month: selMonth,
      startDate: monthRange.startDate,
      endDate: monthRange.endDate,
      summary: monthSummary,
      calendarRecords: monthRecs.map((r) => ({
        id: r.numericId,
        attendanceDate: r.attendanceDate,
        status: r.status,
        notes: r.notes,
        incentiveAmount: r.status === 'PRESENT' ? r.incentiveAmount : 0,
        rateApplied: r.rateApplied,
      })),
    },
    selectedReportingYear: {
      startYear: yearBounds.startYear,
      endYear: yearBounds.endYear,
      startDate: yearBounds.startDate,
      endDate: yearBounds.endDate,
      shortLabel: yearBounds.shortLabel,
      label: yearBounds.label,
      summary: yearSummary,
      months: monthsBreakdown,
    },
    availableReportingYears: Array.from(availableYearsSet).sort((a, b) => b - a),
    history: empAtt.map((r) => ({
      id: r.numericId,
      attendanceDate: r.attendanceDate,
      status: r.status,
      notes: r.notes,
      incentiveAmount: r.status === 'PRESENT' ? r.incentiveAmount : 0,
      rateApplied: r.rateApplied,
    })),
  };
}

export async function getDailyReport(dateStr?: string): Promise<DailyReportPayload> {
  const uid = requireVerifiedUid();
  const targetDate = dateStr && isValidIsoDate(dateStr) ? dateStr : getTodayIsoDate();
  const [settings, departments, employees, attendance] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  const deptById = new Map(departments.map((d) => [d.id, d]));
  const attByEmp = new Map(
    attendance
      .filter((a) => a.attendanceDate === targetDate)
      .map((a) => [a.employeeId, a]),
  );

  const relevantEmps = employees.filter(
    (e) => e.status === 'ACTIVE' || attByEmp.has(e.numericId),
  );

  let present = 0;
  let leave = 0;
  let absent = 0;
  let unmarked = 0;
  let totalIncentive = 0;

  const employeeRows = relevantEmps.map((e) => {
    const att = attByEmp.get(e.numericId);
    const status = (
      att?.status ? (att.status as AttendanceStatus) : 'UNMARKED'
    ) as AttendanceStatus | 'UNMARKED';
    const inc = status === 'PRESENT' && att ? Number(att.incentiveAmount) || 0 : 0;
    if (status === 'PRESENT') {
      present += 1;
      totalIncentive += inc;
    } else if (status === 'LEAVE') {
      leave += 1;
    } else if (status === 'ABSENT') {
      absent += 1;
    } else {
      unmarked += 1;
    }

    return {
      employeeId: e.numericId,
      employeeCode: e.employeeCode,
      name: e.name,
      mobile: e.mobile,
      departmentId: e.departmentId,
      departmentName: deptById.get(e.departmentId)?.name || e.departmentName,
      employeeStatus: e.status,
      attendanceStatus: status,
      incentiveAmount: inc,
      notes: att?.notes || '',
    };
  });

  const departmentRows = departments.map((dept) => {
    const deptEmps = employeeRows.filter((e) => e.departmentId === dept.id);
    return {
      departmentId: dept.id,
      code: dept.code,
      departmentName: dept.name,
      totalEmployees: deptEmps.length,
      present: deptEmps.filter((e) => e.attendanceStatus === 'PRESENT').length,
      leave: deptEmps.filter((e) => e.attendanceStatus === 'LEAVE').length,
      absent: deptEmps.filter((e) => e.attendanceStatus === 'ABSENT').length,
      unmarked: deptEmps.filter((e) => e.attendanceStatus === 'UNMARKED').length,
      incentiveAmount: deptEmps.reduce((sum, e) => sum + e.incentiveAmount, 0),
    };
  });

  return {
    date: targetDate,
    dailyIncentiveRate: settings.dailyIncentiveAmount,
    totals: {
      totalEmployees: employeeRows.length,
      present,
      leave,
      absent,
      unmarked,
      totalIncentive,
    },
    departments: departmentRows,
    employees: employeeRows,
  };
}

function buildMonthSnapshot(
  year: number,
  month: number,
  departments: DepartmentItem[],
  employees: Array<FirestoreEmployeeDoc & { docId: string }>,
  attendance: Array<FirestoreAttendanceDoc & { docId: string }>,
): MonthSnapshot {
  const { startDate, endDate } = getMonthDateRange(year, month);
  const deptById = new Map(departments.map((d) => [d.id, d]));
  const monthAtt = attendance.filter(
    (a) => a.attendanceDate >= startDate && a.attendanceDate <= endDate,
  );

  const byEmp = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();
  for (const a of monthAtt) {
    const cur = byEmp.get(a.employeeId) || {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    if (a.status === 'PRESENT') {
      cur.present += 1;
      cur.incentive += Number(a.incentiveAmount) || 0;
    } else if (a.status === 'LEAVE') {
      cur.leave += 1;
    } else if (a.status === 'ABSENT') {
      cur.absent += 1;
    }
    byEmp.set(a.employeeId, cur);
  }

  const visibleEmps = employees.filter(
    (e) => e.status === 'ACTIVE' || byEmp.has(e.numericId),
  );

  const empRows = visibleEmps.map((e) => {
    const st = byEmp.get(e.numericId) || {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    return {
      employeeId: e.numericId,
      employeeCode: e.employeeCode,
      name: e.name,
      departmentId: e.departmentId,
      departmentName: deptById.get(e.departmentId)?.name || e.departmentName,
      employeeStatus: e.status,
      presentDays: st.present,
      leaveDays: st.leave,
      absentDays: st.absent,
      incentiveAmount: st.incentive,
    };
  });

  const deptRows = departments.map((dept) => {
    const list = empRows.filter((e) => e.departmentId === dept.id);
    return {
      departmentId: dept.id,
      code: dept.code,
      departmentName: dept.name,
      totalEmployees: list.length,
      presentRecords: list.reduce((s, e) => s + e.presentDays, 0),
      leaveRecords: list.reduce((s, e) => s + e.leaveDays, 0),
      absentRecords: list.reduce((s, e) => s + e.absentDays, 0),
      incentiveAmount: list.reduce((s, e) => s + e.incentiveAmount, 0),
    };
  });

  return {
    year,
    month,
    startDate,
    endDate,
    totals: {
      totalEmployees: empRows.length,
      presentRecords: empRows.reduce((s, e) => s + e.presentDays, 0),
      leaveRecords: empRows.reduce((s, e) => s + e.leaveDays, 0),
      absentRecords: empRows.reduce((s, e) => s + e.absentDays, 0),
      totalIncentive: empRows.reduce((s, e) => s + e.incentiveAmount, 0),
    },
    departments: deptRows,
    employees: empRows,
  };
}

export async function getMonthlyReport(params: {
  year: number;
  month: number;
  compareYear: number;
  compareMonth: number;
}): Promise<MonthlyReportPayload> {
  const uid = requireVerifiedUid();
  const [departments, employees, attendance] = await Promise.all([
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  return {
    current: buildMonthSnapshot(
      params.year,
      params.month,
      departments,
      employees,
      attendance,
    ),
    comparison: buildMonthSnapshot(
      params.compareYear,
      params.compareMonth,
      departments,
      employees,
      attendance,
    ),
  };
}

function buildYearlySnapshot(
  startYear: number,
  startMonth: number,
  departments: DepartmentItem[],
  employees: Array<FirestoreEmployeeDoc & { docId: string }>,
  attendance: Array<FirestoreAttendanceDoc & { docId: string }>,
): YearlySnapshot {
  const bounds = getReportingYearBounds(startYear, startMonth);
  const deptById = new Map(departments.map((d) => [d.id, d]));
  const yearAtt = attendance.filter(
    (a) => a.attendanceDate >= bounds.startDate && a.attendanceDate <= bounds.endDate,
  );

  const byEmp = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();
  for (const a of yearAtt) {
    const cur = byEmp.get(a.employeeId) || {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    if (a.status === 'PRESENT') {
      cur.present += 1;
      cur.incentive += Number(a.incentiveAmount) || 0;
    } else if (a.status === 'LEAVE') {
      cur.leave += 1;
    } else if (a.status === 'ABSENT') {
      cur.absent += 1;
    }
    byEmp.set(a.employeeId, cur);
  }

  const visibleEmps = employees.filter(
    (e) => e.status === 'ACTIVE' || byEmp.has(e.numericId),
  );

  const empRows = visibleEmps.map((e) => {
    const st = byEmp.get(e.numericId) || {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    return {
      employeeId: e.numericId,
      employeeCode: e.employeeCode,
      name: e.name,
      departmentId: e.departmentId,
      departmentName: deptById.get(e.departmentId)?.name || e.departmentName,
      employeeStatus: e.status,
      presentDays: st.present,
      leaveDays: st.leave,
      absentDays: st.absent,
      incentiveAmount: st.incentive,
    };
  });

  const deptRows = departments.map((dept) => {
    const list = empRows.filter((e) => e.departmentId === dept.id);
    return {
      departmentId: dept.id,
      code: dept.code,
      departmentName: dept.name,
      totalEmployees: list.length,
      presentDays: list.reduce((s, e) => s + e.presentDays, 0),
      leaveDays: list.reduce((s, e) => s + e.leaveDays, 0),
      absentDays: list.reduce((s, e) => s + e.absentDays, 0),
      incentiveAmount: list.reduce((s, e) => s + e.incentiveAmount, 0),
    };
  });

  const monthlyBreakdown = bounds.months.map((slot) => {
    const slotAtt = yearAtt.filter(
      (a) => a.attendanceDate >= slot.startDate && a.attendanceDate <= slot.endDate,
    );
    const agg = aggregateAttendanceRecords(
      slotAtt.map((a) => ({
        attendanceDate: a.attendanceDate,
        status: a.status,
        incentiveAmount: a.status === 'PRESENT' ? a.incentiveAmount : 0,
      })),
    );
    return {
      key: slot.key,
      year: slot.year,
      month: slot.month,
      monthName: slot.monthName,
      shortLabel: slot.shortLabel,
      fullLabel: slot.fullLabel,
      presentDays: agg.presentDays,
      leaveDays: agg.leaveDays,
      absentDays: agg.absentDays,
      incentiveAmount: agg.totalIncentive,
    };
  });

  return {
    bounds: {
      startYear: bounds.startYear,
      endYear: bounds.endYear,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      shortLabel: bounds.shortLabel,
      label: bounds.label,
    },
    totals: {
      totalEmployees: empRows.length,
      presentDays: empRows.reduce((s, e) => s + e.presentDays, 0),
      leaveDays: empRows.reduce((s, e) => s + e.leaveDays, 0),
      absentDays: empRows.reduce((s, e) => s + e.absentDays, 0),
      totalIncentive: empRows.reduce((s, e) => s + e.incentiveAmount, 0),
    },
    monthlyBreakdown,
    departments: deptRows,
    employees: empRows,
  };
}

export async function getYearlyReport(startYear: number): Promise<YearlyReportPayload> {
  const uid = requireVerifiedUid();
  const [settings, departments, employees, attendance] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
  ]);

  const currentYear = getReportingYearForDate(
    getTodayIsoDate(),
    settings.reportingYearStartMonth,
  );
  const years = new Set<number>([
    currentYear,
    currentYear - 1,
    currentYear + 1,
    startYear,
  ]);
  for (const a of attendance) {
    years.add(
      getReportingYearForDate(a.attendanceDate, settings.reportingYearStartMonth),
    );
  }

  return {
    dailyIncentiveRate: settings.dailyIncentiveAmount,
    availableYears: Array.from(years).sort((a, b) => b - a),
    current: buildYearlySnapshot(
      startYear,
      settings.reportingYearStartMonth,
      departments,
      employees,
      attendance,
    ),
    previous: buildYearlySnapshot(
      startYear - 1,
      settings.reportingYearStartMonth,
      departments,
      employees,
      attendance,
    ),
  };
}

export async function exportFullBackup(): Promise<Record<string, unknown>> {
  const uid = requireVerifiedUid();
  const [settings, departments, employees, attendance, incentives] = await Promise.all([
    fetchOwnerSettings(uid),
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
    fetchOwnerIncentives(uid),
  ]);

  return {
    version: '2.0-firestore',
    application: 'HOTEL THAVASI ATTENDANCE SYSTEM',
    exportedAt: new Date().toISOString(),
    data: {
      settings,
      departments,
      employees: employees.map((e) => ({
        id: e.numericId,
        employeeCode: e.employeeCode,
        name: e.name,
        mobile: e.mobile,
        departmentId: e.departmentId,
        departmentCode: e.departmentCode,
        departmentName: e.departmentName,
        joiningDate: e.joiningDate,
        address: e.address || '',
        status: e.status,
        archivedAt: e.archivedAt || '',
      })),
      attendance: attendance.map((a) => ({
        id: a.numericId,
        employeeId: a.employeeId,
        employeeCode: a.employeeCode,
        employeeName: a.employeeName,
        departmentId: a.departmentId,
        departmentName: a.departmentName,
        attendanceDate: a.attendanceDate,
        status: a.status,
        notes: a.notes || '',
        incentiveAmount: a.incentiveAmount,
        rateApplied: a.rateApplied,
      })),
      incentiveRecords: incentives.map((i) => ({
        employeeId: i.employeeId,
        employeeCode: i.employeeCode,
        incentiveDate: i.incentiveDate,
        amount: i.amount,
        rateApplied: i.rateApplied,
      })),
    },
  };
}

export async function exportDataset(
  dataset: 'employees' | 'attendance' | 'incentives',
): Promise<{ dataset: string; rows: Record<string, string | number | null>[] }> {
  const uid = requireVerifiedUid();
  const [departments, employees, attendance, incentives] = await Promise.all([
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
    fetchOwnerIncentives(uid),
  ]);
  const deptById = new Map(departments.map((d) => [d.id, d.name]));
  const empById = new Map(employees.map((e) => [e.numericId, e]));

  if (dataset === 'employees') {
    return {
      dataset,
      rows: employees.map((e) => ({
        'Employee ID': e.employeeCode,
        'Employee Name': e.name,
        Department: deptById.get(e.departmentId) || e.departmentName,
        Mobile: e.mobile,
        'Joining Date': e.joiningDate,
        Address: e.address || '',
        Status: e.status,
      })),
    };
  }

  if (dataset === 'attendance') {
    return {
      dataset,
      rows: attendance
        .sort((a, b) => b.attendanceDate.localeCompare(a.attendanceDate))
        .map((a) => ({
          Date: a.attendanceDate,
          'Employee ID': a.employeeCode,
          'Employee Name': a.employeeName,
          Department: deptById.get(a.departmentId) || a.departmentName,
          Status: a.status,
          'Incentive (INR)': a.status === 'PRESENT' ? a.incentiveAmount : 0,
          Notes: a.notes || '',
        })),
    };
  }

  return {
    dataset,
    rows: incentives
      .sort((a, b) => b.incentiveDate.localeCompare(a.incentiveDate))
      .map((i) => {
        const emp = empById.get(i.employeeId);
        return {
          Date: i.incentiveDate,
          'Employee ID': i.employeeCode,
          'Employee Name': emp?.name || i.employeeCode,
          Department: emp ? deptById.get(emp.departmentId) || emp.departmentName : '',
          'Daily Rate (INR)': i.rateApplied,
          'Incentive Amount (INR)': i.amount,
        };
      }),
  };
}

export async function restoreFullBackup(payload: unknown): Promise<{
  message: string;
  summary: {
    employeesRestored: number;
    attendanceRestored: number;
    incentivesRestored: number;
  };
}> {
  const uid = requireVerifiedUid();
  const check = validateBackupPayload(payload);
  if (!check.valid) {
    throw new Error(check.error || 'Invalid backup file.');
  }

  const raw = payload as {
    data: {
      settings?: Partial<AppSettings>;
      departments: Array<{
        id?: number;
        numericId?: number;
        code: string;
        name: string;
        displayOrder?: number;
      }>;
      employees: Array<{
        id?: number;
        numericId?: number;
        employeeCode: string;
        name: string;
        mobile?: string;
        departmentId?: number;
        departmentCode?: string;
        departmentName?: string;
        joiningDate: string;
        address?: string;
        status?: EmployeeStatus;
        archivedAt?: string;
      }>;
      attendance: Array<{
        employeeId?: number;
        employeeCode?: string;
        attendanceDate: string;
        status: AttendanceStatus;
        notes?: string;
        incentiveAmount?: number;
        rateApplied?: number;
      }>;
      incentiveRecords: Array<{
        employeeId?: number;
        employeeCode?: string;
        incentiveDate: string;
        amount: number;
        rateApplied?: number;
      }>;
    };
  };

  const [curDepts, curEmps, curAtt, curInc] = await Promise.all([
    fetchOwnerDepartments(uid),
    fetchOwnerEmployees(uid),
    fetchOwnerAttendance(uid),
    fetchOwnerIncentives(uid),
  ]);

  // Phase 1: Clear old attendance, incentives, employees (in safe dependency order)
  const deleteRefs = [
    ...curInc.map((i) => doc(db, 'incentives', i.docId)),
    ...curAtt.map((a) => doc(db, 'attendance', a.docId)),
    ...curEmps.map((e) => doc(db, 'employees', e.docId)),
  ];
  for (let i = 0; i < deleteRefs.length; i += 350) {
    const batch = writeBatch(db);
    for (const ref of deleteRefs.slice(i, i + 350)) {
      batch.delete(ref);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'backup_restore_cleanup');
    }
  }

  // Phase 2: Upsert settings & departments
  if (raw.data.settings) {
    await updateSettingsAndDepartments({
      hotelName: raw.data.settings.hotelName,
      hotelLogo:
        raw.data.settings.hotelLogo && raw.data.settings.hotelLogo.length <= 500
          ? raw.data.settings.hotelLogo
          : DEFAULT_LOGO,
      dailyIncentiveAmount: raw.data.settings.dailyIncentiveAmount,
      reportingYearStartMonth: raw.data.settings.reportingYearStartMonth,
      reportingYearEndMonth: raw.data.settings.reportingYearEndMonth,
      dateFormat: raw.data.settings.dateFormat,
      currencySymbol: raw.data.settings.currencySymbol,
    });
  }

  const deptByOldId = new Map<number, { id: number; code: string; name: string }>();
  const deptByCode = new Map<string, { id: number; code: string; name: string }>();
  const existingDeptCodes = new Set(curDepts.map((d) => d.code));

  const deptBatch = writeBatch(db);
  raw.data.departments.forEach((d, idx) => {
    const safeCode =
      String(d.code || `DEPT_${idx + 1}`)
        .toUpperCase()
        .replace(/[^A-Z0-9_]/g, '_')
        .slice(0, 32) || `DEPT_${idx + 1}`;
    const numId = Number(d.id ?? d.numericId ?? idx + 1) || idx + 1;
    const safeName = sanitizeStr(d.name || safeCode, 80) || safeCode;
    const ref = doc(db, 'departments', `${uid}_${safeCode}`);
    if (existingDeptCodes.has(safeCode)) {
      deptBatch.update(ref, {
        name: safeName,
        displayOrder: Number(d.displayOrder ?? idx + 1) || idx + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      deptBatch.set(ref, {
        ownerId: uid,
        numericId: numId,
        code: safeCode,
        name: safeName,
        displayOrder: Number(d.displayOrder ?? idx + 1) || idx + 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    deptByOldId.set(numId, { id: numId, code: safeCode, name: safeName });
    deptByCode.set(safeCode, { id: numId, code: safeCode, name: safeName });
  });
  try {
    await deptBatch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'departments');
  }

  // Phase 3: Restore employees
  const empByOldId = new Map<
    number,
    { numericId: number; docId: string; code: string; name: string; deptId: number; deptName: string }
  >();
  const empByCode = new Map<
    string,
    { numericId: number; docId: string; code: string; name: string; deptId: number; deptName: string }
  >();

  const defaultDept = Array.from(deptByCode.values())[0];
  let employeesRestored = 0;

  for (let i = 0; i < raw.data.employees.length; i += 350) {
    const batch = writeBatch(db);
    const slice = raw.data.employees.slice(i, i + 350);
    for (let j = 0; j < slice.length; j++) {
      const e = slice[j];
      const numericId = Number(e.id ?? e.numericId ?? i + j + 1) || i + j + 1;
      const safeCode =
        String(e.employeeCode)
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 32) || `HT-EMP-${String(numericId).padStart(3, '0')}`;
      const dept =
        (e.departmentCode ? deptByCode.get(e.departmentCode.toUpperCase()) : undefined) ||
        (e.departmentId ? deptByOldId.get(Number(e.departmentId)) : undefined) ||
        defaultDept;
      const docId = `${uid}_${safeCode}`;
      const safeName = sanitizeStr(e.name, 120) || 'Hotel Staff';
      const safeMobile = /^[0-9+\-\s]{7,20}$/.test(String(e.mobile || ''))
        ? String(e.mobile).trim()
        : '9000000000';
      const safeJoining = isValidIsoDate(e.joiningDate)
        ? e.joiningDate
        : getTodayIsoDate();
      const safeStatus: EmployeeStatus = e.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

      batch.set(doc(db, 'employees', docId), {
        ownerId: uid,
        numericId,
        employeeCode: safeCode,
        name: safeName,
        mobile: safeMobile,
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        joiningDate: safeJoining,
        address: sanitizeStr(e.address || '', 300),
        status: safeStatus,
        archivedAt: safeStatus === 'INACTIVE' ? sanitizeStr(e.archivedAt || new Date().toISOString(), 40) : '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const meta = {
        numericId,
        docId,
        code: safeCode,
        name: safeName,
        deptId: dept.id,
        deptName: dept.name,
      };
      empByOldId.set(numericId, meta);
      empByCode.set(safeCode, meta);
      employeesRestored += 1;
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'employees');
    }
  }

  // Phase 4: Restore attendance + matching incentives atomically
  const incRateByKey = new Map<string, number>();
  for (const inc of raw.data.incentiveRecords) {
    const emp =
      (inc.employeeCode ? empByCode.get(inc.employeeCode.toUpperCase()) : undefined) ||
      (inc.employeeId ? empByOldId.get(Number(inc.employeeId)) : undefined);
    if (!emp || !isValidIsoDate(inc.incentiveDate)) continue;
    incRateByKey.set(
      `${emp.code}_${inc.incentiveDate}`,
      Math.max(0, Math.min(10000, Number(inc.rateApplied ?? inc.amount ?? 10) || 10)),
    );
  }

  let attendanceRestored = 0;
  let incentivesRestored = 0;

  const attOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  const seenAttKeys = new Set<string>();

  for (const a of raw.data.attendance) {
    const emp =
      (a.employeeCode ? empByCode.get(a.employeeCode.toUpperCase()) : undefined) ||
      (a.employeeId ? empByOldId.get(Number(a.employeeId)) : undefined);
    if (!emp || !isValidIsoDate(a.attendanceDate)) continue;
    const dedupKey = `${emp.code}_${a.attendanceDate}`;
    if (seenAttKeys.has(dedupKey)) continue;
    seenAttKeys.add(dedupKey);

    const status: AttendanceStatus =
      a.status === 'PRESENT' || a.status === 'LEAVE' || a.status === 'ABSENT'
        ? a.status
        : 'ABSENT';
    const rate =
      status === 'PRESENT'
        ? incRateByKey.get(dedupKey) ??
          Math.max(0, Math.min(10000, Number(a.rateApplied ?? a.incentiveAmount ?? 10) || 10))
        : 0;
    const amount = status === 'PRESENT' ? rate : 0;
    const docId = `${uid}_${emp.code}_${a.attendanceDate}`;

    attOps.push((batch) =>
      batch.set(doc(db, 'attendance', docId), {
        ownerId: uid,
        numericId: makeNumericAttendanceId(emp.numericId, a.attendanceDate),
        employeeId: emp.numericId,
        employeeDocId: emp.docId,
        employeeCode: emp.code,
        employeeName: emp.name,
        departmentId: emp.deptId,
        departmentName: emp.deptName,
        attendanceDate: a.attendanceDate,
        status,
        notes: sanitizeStr(a.notes || '', 300),
        incentiveAmount: amount,
        rateApplied: rate,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    attendanceRestored += 1;

    if (status === 'PRESENT') {
      attOps.push((batch) =>
        batch.set(doc(db, 'incentives', docId), {
          ownerId: uid,
          employeeId: emp.numericId,
          employeeDocId: emp.docId,
          employeeCode: emp.code,
          attendanceDocId: docId,
          incentiveDate: a.attendanceDate,
          amount,
          rateApplied: rate,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
      );
      incentivesRestored += 1;
    }
  }

  for (let i = 0; i < attOps.length; i += 350) {
    const batch = writeBatch(db);
    for (const fn of attOps.slice(i, i + 350)) {
      fn(batch);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'attendance');
    }
  }

  return {
    message: 'Database restored successfully.',
    summary: {
      employeesRestored,
      attendanceRestored,
      incentivesRestored,
    },
  };
}

export async function listAuthorizedAdmins(): Promise<{
  admins: Array<{
    id: number;
    name: string;
    email: string;
    role: string;
    isActive: boolean;
  }>;
}> {
  const user = auth.currentUser;
  if (!user) return { admins: [] };
  const email = (user.email || '').toLowerCase();
  const baseSelf = [
    {
      id: 1,
      name: user.displayName || email.split('@')[0] || 'Administrator',
      email,
      role: email === PRIMARY_ADMIN_EMAIL ? 'admin' : 'manager',
      isActive: true,
    },
  ];
  if (email !== PRIMARY_ADMIN_EMAIL) {
    return { admins: baseSelf };
  }
  try {
    const snap = await getDocs(query(collection(db, 'admins'), limit(50)));
    const extras = snap.docs.map((d, idx) => {
      const data = d.data();
      return {
        id: idx + 2,
        name: String(data.name || ''),
        email: String(data.email || ''),
        role: String(data.role || 'admin'),
        isActive: Boolean(data.isActive ?? true),
      };
    });
    return { admins: [...baseSelf, ...extras] };
  } catch {
    return { admins: baseSelf };
  }
}
