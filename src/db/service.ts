import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  applicationSettings,
  attendance,
  departments,
  employees,
  incentiveRecords,
  users,
} from './schema.ts';
import {
  aggregateAttendanceRecords,
  computeIncentiveTransition,
  DEFAULT_DEPARTMENTS,
  generateEmployeeCode,
  getMonthDateRange,
  getReportingYearBounds,
  getReportingYearForDate,
  isValidIsoDate,
  type AttendanceStatus,
} from '../utils/attendanceLogic.ts';

function wrapDbError(context: string, error: unknown): never {
  console.error(`[DB Error] ${context}:`, error);
  throw new Error('Database operation failed. Please try again.', {
    cause: error,
  });
}

/**
 * Lazily ensures the 7 required departments and default application_settings row exist.
 * Called on request handlers (never eagerly at server startup).
 */
export async function ensureBaseConfig() {
  try {
    const existingDepts = await db
      .select()
      .from(departments)
      .orderBy(asc(departments.displayOrder), asc(departments.id));

    if (existingDepts.length === 0) {
      await db
        .insert(departments)
        .values(
          DEFAULT_DEPARTMENTS.map((d) => ({
            code: d.code,
            name: d.name,
            displayOrder: d.displayOrder,
          })),
        )
        .onConflictDoNothing({ target: departments.code });
    }

    const existingSettings = await db
      .select()
      .from(applicationSettings)
      .limit(1);

    if (existingSettings.length === 0) {
      await db.insert(applicationSettings).values({
        hotelName: 'HOTEL THAVASI',
        hotelLogo: '/src/assets/images/hotel_thavasi_emblem_1797277740510.jpg',
        dailyIncentiveAmount: 10,
        reportingYearStartMonth: 11,
        reportingYearEndMonth: 10,
        dateFormat: 'DD-MM-YYYY',
        currencySymbol: '₹',
      });
    }

    const [depts, settingsRows] = await Promise.all([
      db
        .select()
        .from(departments)
        .orderBy(asc(departments.displayOrder), asc(departments.id)),
      db.select().from(applicationSettings).limit(1),
    ]);

    return {
      departments: depts,
      settings: settingsRows[0],
    };
  } catch (error) {
    wrapDbError('ensureBaseConfig', error);
  }
}

export async function getPublicBootstrapStatus() {
  try {
    const { settings } = await ensureBaseConfig();
    const userCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);
    return {
      hasAdminAccount: (userCountRows[0]?.count ?? 0) > 0,
      hotelName: settings.hotelName,
      hotelLogo: settings.hotelLogo,
    };
  } catch (error) {
    wrapDbError('getPublicBootstrapStatus', error);
  }
}

export async function getDashboardData(dateStr: string) {
  try {
    const { departments: deptList, settings } = await ensureBaseConfig();
    const [yearNum, monthNum] = dateStr.split('-').map(Number);
    const monthRange = getMonthDateRange(yearNum, monthNum);
    const reportingStartYear = getReportingYearForDate(
      dateStr,
      settings.reportingYearStartMonth,
    );
    const yearBounds = getReportingYearBounds(
      reportingStartYear,
      settings.reportingYearStartMonth,
    );

    const [
      allEmployees,
      todayAttendance,
      todayIncentiveRows,
      monthIncentiveRows,
      yearIncentiveRows,
    ] = await Promise.all([
      db.select().from(employees),
      db.select().from(attendance).where(eq(attendance.attendanceDate, dateStr)),
      db
        .select({
          total: sql<number>`coalesce(sum(${incentiveRecords.amount}), 0)::int`,
        })
        .from(incentiveRecords)
        .where(eq(incentiveRecords.incentiveDate, dateStr)),
      db
        .select({
          total: sql<number>`coalesce(sum(${incentiveRecords.amount}), 0)::int`,
        })
        .from(incentiveRecords)
        .where(
          and(
            gte(incentiveRecords.incentiveDate, monthRange.startDate),
            lte(incentiveRecords.incentiveDate, monthRange.endDate),
          ),
        ),
      db
        .select({
          total: sql<number>`coalesce(sum(${incentiveRecords.amount}), 0)::int`,
        })
        .from(incentiveRecords)
        .where(
          and(
            gte(incentiveRecords.incentiveDate, yearBounds.startDate),
            lte(incentiveRecords.incentiveDate, yearBounds.endDate),
          ),
        ),
    ]);

    const todayIncByEmp = new Map<number, number>();
    const todayIncDetail = await db
      .select()
      .from(incentiveRecords)
      .where(eq(incentiveRecords.incentiveDate, dateStr));
    for (const row of todayIncDetail) {
      todayIncByEmp.set(row.employeeId, row.amount);
    }

    const activeEmployees = allEmployees.filter((e) => e.status === 'ACTIVE');
    const archivedCount = allEmployees.length - activeEmployees.length;

    let todayPresent = 0;
    let todayLeave = 0;
    let todayAbsent = 0;

    const attByDept = new Map<
      number,
      { present: number; leave: number; absent: number; incentive: number }
    >();

    for (const row of todayAttendance) {
      if (row.status === 'PRESENT') todayPresent += 1;
      else if (row.status === 'LEAVE') todayLeave += 1;
      else if (row.status === 'ABSENT') todayAbsent += 1;

      const cur = attByDept.get(row.departmentId) ?? {
        present: 0,
        leave: 0,
        absent: 0,
        incentive: 0,
      };
      if (row.status === 'PRESENT') cur.present += 1;
      else if (row.status === 'LEAVE') cur.leave += 1;
      else if (row.status === 'ABSENT') cur.absent += 1;
      cur.incentive += todayIncByEmp.get(row.employeeId) ?? 0;
      attByDept.set(row.departmentId, cur);
    }

    const empCountByDept = new Map<number, number>();
    for (const emp of activeEmployees) {
      empCountByDept.set(
        emp.departmentId,
        (empCountByDept.get(emp.departmentId) ?? 0) + 1,
      );
    }

    const departmentSummaries = deptList.map((dept) => {
      const total = empCountByDept.get(dept.id) ?? 0;
      const stats = attByDept.get(dept.id) ?? {
        present: 0,
        leave: 0,
        absent: 0,
        incentive: 0,
      };
      const marked = stats.present + stats.leave + stats.absent;
      return {
        id: dept.id,
        code: dept.code,
        name: dept.name,
        displayOrder: dept.displayOrder,
        totalEmployees: total,
        presentToday: stats.present,
        leaveToday: stats.leave,
        absentToday: stats.absent,
        unmarkedToday: Math.max(0, total - marked),
        todayIncentive: stats.incentive,
      };
    });

    return {
      date: dateStr,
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
        todayIncentive: todayIncentiveRows[0]?.total ?? 0,
        currentMonthIncentive: monthIncentiveRows[0]?.total ?? 0,
        totalYearlyIncentive: yearIncentiveRows[0]?.total ?? 0,
      },
      departments: departmentSummaries,
    };
  } catch (error) {
    wrapDbError('getDashboardData', error);
  }
}

export async function listEmployees(filters: {
  departmentId?: number;
  status?: string;
  search?: string;
}) {
  try {
    await ensureBaseConfig();
    const conditions = [];
    if (filters.departmentId) {
      conditions.push(eq(employees.departmentId, filters.departmentId));
    }
    if (filters.status && filters.status !== 'ALL') {
      conditions.push(eq(employees.status, filters.status));
    }
    if (filters.search && filters.search.trim().length > 0) {
      const pattern = `%${filters.search.trim()}%`;
      conditions.push(
        or(
          ilike(employees.name, pattern),
          ilike(employees.employeeCode, pattern),
          ilike(employees.mobile, pattern),
          ilike(departments.name, pattern),
        ),
      );
    }

    const rows = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        name: employees.name,
        mobile: employees.mobile,
        departmentId: employees.departmentId,
        departmentCode: departments.code,
        departmentName: departments.name,
        joiningDate: employees.joiningDate,
        address: employees.address,
        status: employees.status,
        archivedAt: employees.archivedAt,
        createdAt: employees.createdAt,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(asc(departments.displayOrder), asc(employees.employeeCode));

    if (rows.length === 0) return [];

    const empIds = rows.map((r) => r.id);
    const [attCounts, incSums] = await Promise.all([
      db
        .select({
          employeeId: attendance.employeeId,
          status: attendance.status,
          count: sql<number>`count(*)::int`,
        })
        .from(attendance)
        .where(inArray(attendance.employeeId, empIds))
        .groupBy(attendance.employeeId, attendance.status),
      db
        .select({
          employeeId: incentiveRecords.employeeId,
          total: sql<number>`coalesce(sum(${incentiveRecords.amount}), 0)::int`,
        })
        .from(incentiveRecords)
        .where(inArray(incentiveRecords.employeeId, empIds))
        .groupBy(incentiveRecords.employeeId),
    ]);

    const attMap = new Map<
      number,
      { present: number; leave: number; absent: number }
    >();
    for (const c of attCounts) {
      const cur = attMap.get(c.employeeId) ?? { present: 0, leave: 0, absent: 0 };
      if (c.status === 'PRESENT') cur.present = c.count;
      else if (c.status === 'LEAVE') cur.leave = c.count;
      else if (c.status === 'ABSENT') cur.absent = c.count;
      attMap.set(c.employeeId, cur);
    }

    const incMap = new Map<number, number>();
    for (const s of incSums) {
      incMap.set(s.employeeId, s.total);
    }

    return rows.map((r) => {
      const counts = attMap.get(r.id) ?? { present: 0, leave: 0, absent: 0 };
      return {
        ...r,
        totalPresentDays: counts.present,
        totalLeaveDays: counts.leave,
        totalAbsentDays: counts.absent,
        totalIncentiveEarned: incMap.get(r.id) ?? 0,
      };
    });
  } catch (error) {
    wrapDbError('listEmployees', error);
  }
}

export async function createEmployee(input: {
  name: string;
  mobile: string;
  departmentId: number;
  joiningDate: string;
  address?: string;
  status?: 'ACTIVE' | 'INACTIVE';
}) {
  try {
    return await db.transaction(async (tx) => {
      const [dept] = await tx
        .select()
        .from(departments)
        .where(eq(departments.id, input.departmentId))
        .limit(1);
      if (!dept) {
        throw new Error('Selected department does not exist.');
      }

      const existing = await tx
        .select({ employeeCode: employees.employeeCode })
        .from(employees);
      const employeeCode = generateEmployeeCode(
        dept.code,
        existing.map((e) => e.employeeCode),
      );

      const [created] = await tx
        .insert(employees)
        .values({
          employeeCode,
          name: input.name.trim(),
          mobile: input.mobile.trim(),
          departmentId: dept.id,
          joiningDate: input.joiningDate,
          address: input.address?.trim() || null,
          status: input.status ?? 'ACTIVE',
          archivedAt: input.status === 'INACTIVE' ? new Date() : null,
        })
        .returning();

      return {
        ...created,
        departmentCode: dept.code,
        departmentName: dept.name,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('department')) {
      throw error;
    }
    wrapDbError('createEmployee', error);
  }
}

export async function updateEmployee(
  id: number,
  input: {
    name?: string;
    mobile?: string;
    departmentId?: number;
    joiningDate?: string;
    address?: string | null;
    status?: 'ACTIVE' | 'INACTIVE';
  },
) {
  try {
    const [existing] = await db
      .select()
      .from(employees)
      .where(eq(employees.id, id))
      .limit(1);
    if (!existing) return null;

    const nextStatus = input.status ?? existing.status;
    const [updated] = await db
      .update(employees)
      .set({
        name: input.name !== undefined ? input.name.trim() : existing.name,
        mobile: input.mobile !== undefined ? input.mobile.trim() : existing.mobile,
        departmentId: input.departmentId ?? existing.departmentId,
        joiningDate: input.joiningDate ?? existing.joiningDate,
        address:
          input.address !== undefined
            ? input.address?.trim() || null
            : existing.address,
        status: nextStatus,
        archivedAt:
          nextStatus === 'INACTIVE'
            ? existing.archivedAt ?? new Date()
            : null,
        updatedAt: new Date(),
      })
      .where(eq(employees.id, id))
      .returning();

    const [dept] = await db
      .select()
      .from(departments)
      .where(eq(departments.id, updated.departmentId))
      .limit(1);

    return {
      ...updated,
      departmentCode: dept?.code ?? '',
      departmentName: dept?.name ?? '',
    };
  } catch (error) {
    wrapDbError('updateEmployee', error);
  }
}

export async function archiveEmployee(id: number) {
  try {
    const [updated] = await db
      .update(employees)
      .set({
        status: 'INACTIVE',
        archivedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(employees.id, id))
      .returning();
    return updated ?? null;
  } catch (error) {
    wrapDbError('archiveEmployee', error);
  }
}

export async function getAttendanceSheet(dateStr: string, departmentId?: number) {
  try {
    const { settings } = await ensureBaseConfig();

    const deptCondition = departmentId
      ? eq(employees.departmentId, departmentId)
      : undefined;

    const [empRows, attRows, incRows] = await Promise.all([
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          name: employees.name,
          mobile: employees.mobile,
          departmentId: employees.departmentId,
          departmentCode: departments.code,
          departmentName: departments.name,
          joiningDate: employees.joiningDate,
          status: employees.status,
        })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .where(deptCondition)
        .orderBy(asc(departments.displayOrder), asc(employees.employeeCode)),
      db.select().from(attendance).where(eq(attendance.attendanceDate, dateStr)),
      db
        .select()
        .from(incentiveRecords)
        .where(eq(incentiveRecords.incentiveDate, dateStr)),
    ]);

    const attByEmp = new Map(attRows.map((r) => [r.employeeId, r]));
    const incByEmp = new Map(incRows.map((r) => [r.employeeId, r]));

    // Include all ACTIVE employees plus any INACTIVE employee who already has a historical record on this date
    const visibleRows = empRows
      .filter((e) => e.status === 'ACTIVE' || attByEmp.has(e.id))
      .map((e) => {
        const att = attByEmp.get(e.id);
        const inc = incByEmp.get(e.id);
        return {
          employeeId: e.id,
          employeeCode: e.employeeCode,
          name: e.name,
          mobile: e.mobile,
          departmentId: e.departmentId,
          departmentCode: e.departmentCode,
          departmentName: e.departmentName,
          employeeStatus: e.status,
          attendanceId: att?.id ?? null,
          status: (att?.status as AttendanceStatus) ?? null,
          notes: att?.notes ?? '',
          incentiveAmount: inc?.amount ?? 0,
          rateApplied: inc?.rateApplied ?? null,
        };
      });

    return {
      date: dateStr,
      dailyIncentiveAmount: settings.dailyIncentiveAmount,
      rows: visibleRows,
    };
  } catch (error) {
    wrapDbError('getAttendanceSheet', error);
  }
}

export async function saveAttendanceBatch(input: {
  date: string;
  records: Array<{
    employeeId: number;
    status: AttendanceStatus;
    notes?: string;
  }>;
  markedByUserId: number;
}) {
  try {
    const { settings } = await ensureBaseConfig();
    const currentDailyRate = settings.dailyIncentiveAmount;

    return await db.transaction(async (tx) => {
      const empIds = Array.from(new Set(input.records.map((r) => r.employeeId)));
      if (empIds.length === 0) {
        return { savedCount: 0, totalIncentive: 0 };
      }

      const [empList, existingAttRows, existingIncRows] = await Promise.all([
        tx.select().from(employees).where(inArray(employees.id, empIds)),
        tx
          .select()
          .from(attendance)
          .where(
            and(
              inArray(attendance.employeeId, empIds),
              eq(attendance.attendanceDate, input.date),
            ),
          ),
        tx
          .select()
          .from(incentiveRecords)
          .where(
            and(
              inArray(incentiveRecords.employeeId, empIds),
              eq(incentiveRecords.incentiveDate, input.date),
            ),
          ),
      ]);

      const empMap = new Map(empList.map((e) => [e.id, e]));
      const prevAttMap = new Map(existingAttRows.map((a) => [a.employeeId, a]));
      const prevIncMap = new Map(existingIncRows.map((i) => [i.employeeId, i]));

      let savedCount = 0;
      let totalIncentive = 0;

      for (const rec of input.records) {
        const emp = empMap.get(rec.employeeId);
        if (!emp) continue;

        const prevAtt = prevAttMap.get(rec.employeeId) ?? null;
        const prevInc = prevIncMap.get(rec.employeeId) ?? null;

        const [upsertedAtt] = await tx
          .insert(attendance)
          .values({
            employeeId: emp.id,
            departmentId: prevAtt?.departmentId ?? emp.departmentId,
            attendanceDate: input.date,
            status: rec.status,
            markedByUserId: input.markedByUserId,
            notes: rec.notes?.trim() || null,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [attendance.employeeId, attendance.attendanceDate],
            set: {
              status: rec.status,
              markedByUserId: input.markedByUserId,
              notes: rec.notes?.trim() || null,
              updatedAt: new Date(),
            },
          })
          .returning();

        const transition = computeIncentiveTransition({
          previousStatus: (prevAtt?.status as AttendanceStatus) ?? null,
          newStatus: rec.status,
          existingRateApplied: prevInc?.rateApplied ?? null,
          currentDailyRate,
        });

        if (transition.action === 'INSERT') {
          await tx
            .insert(incentiveRecords)
            .values({
              employeeId: emp.id,
              attendanceId: upsertedAtt.id,
              incentiveDate: input.date,
              amount: transition.amount,
              rateApplied: transition.rateApplied,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [incentiveRecords.employeeId, incentiveRecords.incentiveDate],
              set: {
                attendanceId: upsertedAtt.id,
                amount: transition.amount,
                rateApplied: transition.rateApplied,
                updatedAt: new Date(),
              },
            });
          totalIncentive += transition.amount;
        } else if (transition.action === 'KEEP') {
          totalIncentive += transition.amount;
        } else if (transition.action === 'DELETE') {
          await tx
            .delete(incentiveRecords)
            .where(
              and(
                eq(incentiveRecords.employeeId, emp.id),
                eq(incentiveRecords.incentiveDate, input.date),
              ),
            );
        }

        savedCount += 1;
      }

      return { savedCount, totalIncentive };
    });
  } catch (error) {
    wrapDbError('saveAttendanceBatch', error);
  }
}

export async function getEmployeeProfile(
  employeeId: number,
  options: { month: number; year: number; reportingYear: number },
) {
  try {
    const { settings } = await ensureBaseConfig();

    const [empRow] = await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        name: employees.name,
        mobile: employees.mobile,
        departmentId: employees.departmentId,
        departmentCode: departments.code,
        departmentName: departments.name,
        joiningDate: employees.joiningDate,
        address: employees.address,
        status: employees.status,
        archivedAt: employees.archivedAt,
        createdAt: employees.createdAt,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(eq(employees.id, employeeId))
      .limit(1);

    if (!empRow) return null;

    const [allAtt, allInc] = await Promise.all([
      db
        .select()
        .from(attendance)
        .where(eq(attendance.employeeId, employeeId))
        .orderBy(desc(attendance.attendanceDate)),
      db
        .select()
        .from(incentiveRecords)
        .where(eq(incentiveRecords.employeeId, employeeId)),
    ]);

    const incByDate = new Map(allInc.map((i) => [i.incentiveDate, i]));

    const mergedHistory = allAtt.map((a) => {
      const inc = incByDate.get(a.attendanceDate);
      return {
        id: a.id,
        attendanceDate: a.attendanceDate,
        status: a.status as AttendanceStatus,
        notes: a.notes ?? '',
        incentiveAmount: inc?.amount ?? 0,
        rateApplied: inc?.rateApplied ?? (a.status === 'PRESENT' ? settings.dailyIncentiveAmount : 0),
      };
    });

    const lifetimeSummary = aggregateAttendanceRecords(mergedHistory);

    // Selected Month
    const monthRange = getMonthDateRange(options.year, options.month);
    const monthRecords = mergedHistory.filter(
      (r) =>
        r.attendanceDate >= monthRange.startDate &&
        r.attendanceDate <= monthRange.endDate,
    );
    const monthlySummary = aggregateAttendanceRecords(monthRecords);

    // Selected Reporting Year (Nov–Oct)
    const yearBounds = getReportingYearBounds(
      options.reportingYear,
      settings.reportingYearStartMonth,
    );
    const yearRecords = mergedHistory.filter(
      (r) =>
        r.attendanceDate >= yearBounds.startDate &&
        r.attendanceDate <= yearBounds.endDate,
    );
    const yearlySummary = aggregateAttendanceRecords(yearRecords);

    const monthWiseStatement = yearBounds.months.map((slot) => {
      const slotRows = yearRecords.filter(
        (r) =>
          r.attendanceDate >= slot.startDate && r.attendanceDate <= slot.endDate,
      );
      const agg = aggregateAttendanceRecords(slotRows);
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

    const availableYearsSet = new Set<number>([options.reportingYear]);
    for (const r of mergedHistory) {
      availableYearsSet.add(
        getReportingYearForDate(r.attendanceDate, settings.reportingYearStartMonth),
      );
    }

    return {
      employee: empRow,
      dailyIncentiveRate: settings.dailyIncentiveAmount,
      lifetimeSummary,
      selectedMonth: {
        year: options.year,
        month: options.month,
        startDate: monthRange.startDate,
        endDate: monthRange.endDate,
        summary: monthlySummary,
        calendarRecords: monthRecords,
      },
      selectedReportingYear: {
        ...yearBounds,
        summary: yearlySummary,
        months: monthWiseStatement,
      },
      availableReportingYears: Array.from(availableYearsSet).sort((a, b) => b - a),
      history: mergedHistory,
    };
  } catch (error) {
    wrapDbError('getEmployeeProfile', error);
  }
}

export async function getDailyOverallReport(dateStr: string) {
  try {
    const { departments: deptList, settings } = await ensureBaseConfig();
    const [allEmps, dayAtt, dayInc] = await Promise.all([
      db
        .select({
          id: employees.id,
          employeeCode: employees.employeeCode,
          name: employees.name,
          mobile: employees.mobile,
          departmentId: employees.departmentId,
          departmentName: departments.name,
          departmentCode: departments.code,
          status: employees.status,
        })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .orderBy(asc(departments.displayOrder), asc(employees.employeeCode)),
      db.select().from(attendance).where(eq(attendance.attendanceDate, dateStr)),
      db
        .select()
        .from(incentiveRecords)
        .where(eq(incentiveRecords.incentiveDate, dateStr)),
    ]);

    const attByEmp = new Map(dayAtt.map((a) => [a.employeeId, a]));
    const incByEmp = new Map(dayInc.map((i) => [i.employeeId, i]));

    const relevantEmployees = allEmps.filter(
      (e) => e.status === 'ACTIVE' || attByEmp.has(e.id),
    );

    const employeeList = relevantEmployees.map((e) => {
      const att = attByEmp.get(e.id);
      const inc = incByEmp.get(e.id);
      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        name: e.name,
        mobile: e.mobile,
        departmentId: att?.departmentId ?? e.departmentId,
        departmentName: e.departmentName,
        employeeStatus: e.status,
        attendanceStatus: (att?.status
          ? (att.status as AttendanceStatus)
          : 'UNMARKED') as AttendanceStatus | 'UNMARKED',
        incentiveAmount: inc?.amount ?? 0,
        notes: att?.notes ?? '',
      };
    });

    const deptSummary = deptList.map((dept) => {
      const deptEmps = employeeList.filter((e) => e.departmentId === dept.id);
      const present = deptEmps.filter((e) => e.attendanceStatus === 'PRESENT').length;
      const leave = deptEmps.filter((e) => e.attendanceStatus === 'LEAVE').length;
      const absent = deptEmps.filter((e) => e.attendanceStatus === 'ABSENT').length;
      const unmarked = deptEmps.filter((e) => e.attendanceStatus === 'UNMARKED').length;
      const incentive = deptEmps.reduce((s, e) => s + e.incentiveAmount, 0);
      return {
        departmentId: dept.id,
        code: dept.code,
        departmentName: dept.name,
        totalEmployees: deptEmps.length,
        present,
        leave,
        absent,
        unmarked,
        incentiveAmount: incentive,
      };
    });

    const totals = {
      totalEmployees: employeeList.length,
      present: employeeList.filter((e) => e.attendanceStatus === 'PRESENT').length,
      leave: employeeList.filter((e) => e.attendanceStatus === 'LEAVE').length,
      absent: employeeList.filter((e) => e.attendanceStatus === 'ABSENT').length,
      unmarked: employeeList.filter((e) => e.attendanceStatus === 'UNMARKED').length,
      totalIncentive: employeeList.reduce((s, e) => s + e.incentiveAmount, 0),
    };

    return {
      date: dateStr,
      dailyIncentiveRate: settings.dailyIncentiveAmount,
      totals,
      departments: deptSummary,
      employees: employeeList,
    };
  } catch (error) {
    wrapDbError('getDailyOverallReport', error);
  }
}

async function computeMonthSnapshot(year: number, month: number) {
  const { departments: deptList } = await ensureBaseConfig();
  const range = getMonthDateRange(year, month);
  const [allEmps, monthAtt, monthInc] = await Promise.all([
    db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        name: employees.name,
        mobile: employees.mobile,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        status: employees.status,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .orderBy(asc(departments.displayOrder), asc(employees.employeeCode)),
    db
      .select()
      .from(attendance)
      .where(
        and(
          gte(attendance.attendanceDate, range.startDate),
          lte(attendance.attendanceDate, range.endDate),
        ),
      ),
    db
      .select()
      .from(incentiveRecords)
      .where(
        and(
          gte(incentiveRecords.incentiveDate, range.startDate),
          lte(incentiveRecords.incentiveDate, range.endDate),
        ),
      ),
  ]);

  const incKeyMap = new Map(
    monthInc.map((i) => [`${i.employeeId}:${i.incentiveDate}`, i.amount]),
  );

  const empStats = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();
  const deptStats = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();

  let totalPresent = 0;
  let totalLeave = 0;
  let totalAbsent = 0;
  let totalIncentive = 0;

  for (const a of monthAtt) {
    const inc = incKeyMap.get(`${a.employeeId}:${a.attendanceDate}`) ?? 0;
    const es = empStats.get(a.employeeId) ?? {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    const ds = deptStats.get(a.departmentId) ?? {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };

    if (a.status === 'PRESENT') {
      es.present += 1;
      ds.present += 1;
      totalPresent += 1;
    } else if (a.status === 'LEAVE') {
      es.leave += 1;
      ds.leave += 1;
      totalLeave += 1;
    } else if (a.status === 'ABSENT') {
      es.absent += 1;
      ds.absent += 1;
      totalAbsent += 1;
    }
    es.incentive += inc;
    ds.incentive += inc;
    totalIncentive += inc;

    empStats.set(a.employeeId, es);
    deptStats.set(a.departmentId, ds);
  }

  const relevantEmps = allEmps.filter(
    (e) => e.status === 'ACTIVE' || empStats.has(e.id),
  );

  const employeeSummary = relevantEmps.map((e) => {
    const s = empStats.get(e.id) ?? {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    return {
      employeeId: e.id,
      employeeCode: e.employeeCode,
      name: e.name,
      departmentId: e.departmentId,
      departmentName: e.departmentName,
      employeeStatus: e.status,
      presentDays: s.present,
      leaveDays: s.leave,
      absentDays: s.absent,
      incentiveAmount: s.incentive,
    };
  });

  const departmentSummary = deptList.map((dept) => {
    const empCount = relevantEmps.filter((e) => e.departmentId === dept.id).length;
    const s = deptStats.get(dept.id) ?? {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    return {
      departmentId: dept.id,
      code: dept.code,
      departmentName: dept.name,
      totalEmployees: empCount,
      presentRecords: s.present,
      leaveRecords: s.leave,
      absentRecords: s.absent,
      incentiveAmount: s.incentive,
    };
  });

  return {
    year,
    month,
    startDate: range.startDate,
    endDate: range.endDate,
    totals: {
      totalEmployees: relevantEmps.length,
      presentRecords: totalPresent,
      leaveRecords: totalLeave,
      absentRecords: totalAbsent,
      totalIncentive,
    },
    departments: departmentSummary,
    employees: employeeSummary,
  };
}

export async function getMonthlyOverallReport(params: {
  year: number;
  month: number;
  compareYear: number;
  compareMonth: number;
}) {
  try {
    const [current, comparison] = await Promise.all([
      computeMonthSnapshot(params.year, params.month),
      computeMonthSnapshot(params.compareYear, params.compareMonth),
    ]);

    return {
      current,
      comparison,
    };
  } catch (error) {
    wrapDbError('getMonthlyOverallReport', error);
  }
}

async function computeYearlySnapshot(startYear: number, startMonth: number) {
  const { departments: deptList } = await ensureBaseConfig();
  const bounds = getReportingYearBounds(startYear, startMonth);

  const [allEmps, yearAtt, yearInc] = await Promise.all([
    db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        name: employees.name,
        mobile: employees.mobile,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        status: employees.status,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .orderBy(asc(departments.displayOrder), asc(employees.employeeCode)),
    db
      .select()
      .from(attendance)
      .where(
        and(
          gte(attendance.attendanceDate, bounds.startDate),
          lte(attendance.attendanceDate, bounds.endDate),
        ),
      ),
    db
      .select()
      .from(incentiveRecords)
      .where(
        and(
          gte(incentiveRecords.incentiveDate, bounds.startDate),
          lte(incentiveRecords.incentiveDate, bounds.endDate),
        ),
      ),
  ]);

  const incKeyMap = new Map(
    yearInc.map((i) => [`${i.employeeId}:${i.incentiveDate}`, i.amount]),
  );

  const monthBuckets = new Map<
    string,
    { present: number; leave: number; absent: number; incentive: number }
  >();
  for (const m of bounds.months) {
    monthBuckets.set(m.key, { present: 0, leave: 0, absent: 0, incentive: 0 });
  }

  const deptBuckets = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();
  const empBuckets = new Map<
    number,
    { present: number; leave: number; absent: number; incentive: number }
  >();

  let totalPresent = 0;
  let totalLeave = 0;
  let totalAbsent = 0;
  let totalIncentive = 0;

  for (const a of yearAtt) {
    const inc = incKeyMap.get(`${a.employeeId}:${a.attendanceDate}`) ?? 0;
    const mKey = a.attendanceDate.slice(0, 7);
    const mb = monthBuckets.get(mKey);
    const dbkt = deptBuckets.get(a.departmentId) ?? {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };
    const eb = empBuckets.get(a.employeeId) ?? {
      present: 0,
      leave: 0,
      absent: 0,
      incentive: 0,
    };

    if (a.status === 'PRESENT') {
      if (mb) mb.present += 1;
      dbkt.present += 1;
      eb.present += 1;
      totalPresent += 1;
    } else if (a.status === 'LEAVE') {
      if (mb) mb.leave += 1;
      dbkt.leave += 1;
      eb.leave += 1;
      totalLeave += 1;
    } else if (a.status === 'ABSENT') {
      if (mb) mb.absent += 1;
      dbkt.absent += 1;
      eb.absent += 1;
      totalAbsent += 1;
    }

    if (mb) mb.incentive += inc;
    dbkt.incentive += inc;
    eb.incentive += inc;
    totalIncentive += inc;

    deptBuckets.set(a.departmentId, dbkt);
    empBuckets.set(a.employeeId, eb);
  }

  const relevantEmps = allEmps.filter(
    (e) => e.status === 'ACTIVE' || empBuckets.has(e.id),
  );

  return {
    bounds,
    totals: {
      totalEmployees: relevantEmps.length,
      presentDays: totalPresent,
      leaveDays: totalLeave,
      absentDays: totalAbsent,
      totalIncentive,
    },
    monthlyBreakdown: bounds.months.map((m) => {
      const b = monthBuckets.get(m.key) ?? {
        present: 0,
        leave: 0,
        absent: 0,
        incentive: 0,
      };
      return {
        key: m.key,
        year: m.year,
        month: m.month,
        monthName: m.monthName,
        shortLabel: m.shortLabel,
        fullLabel: m.fullLabel,
        presentDays: b.present,
        leaveDays: b.leave,
        absentDays: b.absent,
        incentiveAmount: b.incentive,
      };
    }),
    departments: deptList.map((dept) => {
      const b = deptBuckets.get(dept.id) ?? {
        present: 0,
        leave: 0,
        absent: 0,
        incentive: 0,
      };
      return {
        departmentId: dept.id,
        code: dept.code,
        departmentName: dept.name,
        totalEmployees: relevantEmps.filter((e) => e.departmentId === dept.id).length,
        presentDays: b.present,
        leaveDays: b.leave,
        absentDays: b.absent,
        incentiveAmount: b.incentive,
      };
    }),
    employees: relevantEmps.map((e) => {
      const b = empBuckets.get(e.id) ?? {
        present: 0,
        leave: 0,
        absent: 0,
        incentive: 0,
      };
      return {
        employeeId: e.id,
        employeeCode: e.employeeCode,
        name: e.name,
        departmentId: e.departmentId,
        departmentName: e.departmentName,
        employeeStatus: e.status,
        presentDays: b.present,
        leaveDays: b.leave,
        absentDays: b.absent,
        incentiveAmount: b.incentive,
      };
    }),
  };
}

export async function getYearlyOverallReport(startYear: number) {
  try {
    const { settings } = await ensureBaseConfig();
    const startMonth = settings.reportingYearStartMonth;
    const [currentYear, previousYear, dateMinMax] = await Promise.all([
      computeYearlySnapshot(startYear, startMonth),
      computeYearlySnapshot(startYear - 1, startMonth),
      db
        .select({
          minDate: sql<string | null>`min(${attendance.attendanceDate})`,
          maxDate: sql<string | null>`max(${attendance.attendanceDate})`,
        })
        .from(attendance),
    ]);

    const yearsSet = new Set<number>([startYear, startYear - 1]);
    const minDate = dateMinMax[0]?.minDate;
    const maxDate = dateMinMax[0]?.maxDate;
    if (minDate && isValidIsoDate(minDate)) {
      const minY = getReportingYearForDate(minDate, startMonth);
      const maxY =
        maxDate && isValidIsoDate(maxDate)
          ? getReportingYearForDate(maxDate, startMonth)
          : startYear;
      for (let y = minY; y <= Math.max(maxY, startYear); y++) {
        yearsSet.add(y);
      }
    }

    return {
      dailyIncentiveRate: settings.dailyIncentiveAmount,
      availableYears: Array.from(yearsSet).sort((a, b) => b - a),
      current: currentYear,
      previous: previousYear,
    };
  } catch (error) {
    wrapDbError('getYearlyOverallReport', error);
  }
}

export async function searchGlobal(query: string) {
  try {
    const q = query.trim();
    if (!q) return [];
    const pattern = `%${q}%`;
    return await db
      .select({
        id: employees.id,
        employeeCode: employees.employeeCode,
        name: employees.name,
        mobile: employees.mobile,
        departmentId: employees.departmentId,
        departmentName: departments.name,
        status: employees.status,
      })
      .from(employees)
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .where(
        or(
          ilike(employees.name, pattern),
          ilike(employees.employeeCode, pattern),
          ilike(employees.mobile, pattern),
          ilike(departments.name, pattern),
        ),
      )
      .orderBy(asc(employees.name))
      .limit(15);
  } catch (error) {
    wrapDbError('searchGlobal', error);
  }
}

export async function updateSettingsAndDepartments(input: {
  hotelName?: string;
  hotelLogo?: string;
  dailyIncentiveAmount?: number;
  reportingYearStartMonth?: number;
  reportingYearEndMonth?: number;
  dateFormat?: string;
  currencySymbol?: string;
  departments?: Array<{ id: number; name: string }>;
}) {
  try {
    const { settings } = await ensureBaseConfig();
    return await db.transaction(async (tx) => {
      const [updatedSettings] = await tx
        .update(applicationSettings)
        .set({
          hotelName:
            input.hotelName !== undefined
              ? input.hotelName.trim() || 'HOTEL THAVASI'
              : settings.hotelName,
          hotelLogo:
            input.hotelLogo !== undefined ? input.hotelLogo : settings.hotelLogo,
          dailyIncentiveAmount:
            input.dailyIncentiveAmount !== undefined
              ? Math.max(0, Math.floor(input.dailyIncentiveAmount))
              : settings.dailyIncentiveAmount,
          reportingYearStartMonth:
            input.reportingYearStartMonth !== undefined
              ? Math.min(12, Math.max(1, Math.floor(input.reportingYearStartMonth)))
              : settings.reportingYearStartMonth,
          reportingYearEndMonth:
            input.reportingYearEndMonth !== undefined
              ? Math.min(12, Math.max(1, Math.floor(input.reportingYearEndMonth)))
              : settings.reportingYearEndMonth,
          dateFormat: input.dateFormat ?? settings.dateFormat,
          currencySymbol: input.currencySymbol ?? settings.currencySymbol,
          updatedAt: new Date(),
        })
        .where(eq(applicationSettings.id, settings.id))
        .returning();

      if (input.departments && input.departments.length > 0) {
        for (const d of input.departments) {
          const cleanName = d.name.trim();
          if (cleanName) {
            await tx
              .update(departments)
              .set({ name: cleanName })
              .where(eq(departments.id, d.id));
          }
        }
      }

      const updatedDepts = await tx
        .select()
        .from(departments)
        .orderBy(asc(departments.displayOrder), asc(departments.id));

      return {
        settings: updatedSettings,
        departments: updatedDepts,
      };
    });
  } catch (error) {
    wrapDbError('updateSettingsAndDepartments', error);
  }
}

export async function generateFullBackup() {
  try {
    const { settings } = await ensureBaseConfig();
    const [deptRows, empRows, attRows, incRows] = await Promise.all([
      db.select().from(departments).orderBy(asc(departments.displayOrder)),
      db.select().from(employees).orderBy(asc(employees.id)),
      db.select().from(attendance).orderBy(asc(attendance.attendanceDate)),
      db.select().from(incentiveRecords).orderBy(asc(incentiveRecords.incentiveDate)),
    ]);

    const deptCodeById = new Map(deptRows.map((d) => [d.id, d.code]));
    const empCodeById = new Map(empRows.map((e) => [e.id, e.employeeCode]));

    return {
      version: '1.0',
      application: 'HOTEL THAVASI ATTENDANCE SYSTEM',
      exportedAt: new Date().toISOString(),
      data: {
        settings: {
          hotelName: settings.hotelName,
          hotelLogo: settings.hotelLogo,
          dailyIncentiveAmount: settings.dailyIncentiveAmount,
          reportingYearStartMonth: settings.reportingYearStartMonth,
          reportingYearEndMonth: settings.reportingYearEndMonth,
          dateFormat: settings.dateFormat,
          currencySymbol: settings.currencySymbol,
        },
        departments: deptRows.map((d) => ({
          code: d.code,
          name: d.name,
          displayOrder: d.displayOrder,
        })),
        employees: empRows.map((e) => ({
          employeeCode: e.employeeCode,
          name: e.name,
          mobile: e.mobile,
          departmentCode: deptCodeById.get(e.departmentId) ?? 'OTHER',
          joiningDate: e.joiningDate,
          address: e.address,
          status: e.status,
          archivedAt: e.archivedAt ? e.archivedAt.toISOString() : null,
        })),
        attendance: attRows.map((a) => ({
          employeeCode: empCodeById.get(a.employeeId) ?? '',
          departmentCode: deptCodeById.get(a.departmentId) ?? 'OTHER',
          attendanceDate: a.attendanceDate,
          status: a.status,
          notes: a.notes,
        })),
        incentiveRecords: incRows.map((i) => ({
          employeeCode: empCodeById.get(i.employeeId) ?? '',
          incentiveDate: i.incentiveDate,
          amount: i.amount,
          rateApplied: i.rateApplied,
        })),
      },
    };
  } catch (error) {
    wrapDbError('generateFullBackup', error);
  }
}

export async function restoreFullBackup(
  payload: {
    data: {
      settings?: {
        hotelName?: string;
        hotelLogo?: string;
        dailyIncentiveAmount?: number;
        reportingYearStartMonth?: number;
        reportingYearEndMonth?: number;
        dateFormat?: string;
        currencySymbol?: string;
      };
      departments: Array<{ code: string; name: string; displayOrder?: number }>;
      employees: Array<{
        employeeCode: string;
        name: string;
        mobile: string;
        departmentCode: string;
        joiningDate: string;
        address?: string | null;
        status?: string;
        archivedAt?: string | null;
      }>;
      attendance: Array<{
        employeeCode: string;
        departmentCode?: string;
        attendanceDate: string;
        status: string;
        notes?: string | null;
      }>;
      incentiveRecords: Array<{
        employeeCode: string;
        incentiveDate: string;
        amount: number;
        rateApplied?: number;
      }>;
    };
  },
  restoredByUserId: number,
) {
  try {
    return await db.transaction(async (tx) => {
      // Clear operational data safely inside transaction (preserving admin users)
      await tx.delete(incentiveRecords);
      await tx.delete(attendance);
      await tx.delete(employees);

      // Upsert departments
      const deptIdByCode = new Map<string, number>();
      for (let i = 0; i < payload.data.departments.length; i++) {
        const d = payload.data.departments[i];
        const [upserted] = await tx
          .insert(departments)
          .values({
            code: d.code,
            name: d.name,
            displayOrder: d.displayOrder ?? i + 1,
          })
          .onConflictDoUpdate({
            target: departments.code,
            set: { name: d.name, displayOrder: d.displayOrder ?? i + 1 },
          })
          .returning();
        deptIdByCode.set(upserted.code, upserted.id);
      }

      const allCurrentDepts = await tx.select().from(departments);
      for (const d of allCurrentDepts) {
        deptIdByCode.set(d.code, d.id);
      }
      const fallbackDeptId = allCurrentDepts[0].id;

      // Update settings if present
      if (payload.data.settings) {
        const s = payload.data.settings;
        const existingSettings = await tx.select().from(applicationSettings).limit(1);
        if (existingSettings[0]) {
          await tx
            .update(applicationSettings)
            .set({
              hotelName: s.hotelName ?? existingSettings[0].hotelName,
              hotelLogo: s.hotelLogo ?? existingSettings[0].hotelLogo,
              dailyIncentiveAmount:
                s.dailyIncentiveAmount ?? existingSettings[0].dailyIncentiveAmount,
              reportingYearStartMonth:
                s.reportingYearStartMonth ??
                existingSettings[0].reportingYearStartMonth,
              reportingYearEndMonth:
                s.reportingYearEndMonth ??
                existingSettings[0].reportingYearEndMonth,
              dateFormat: s.dateFormat ?? existingSettings[0].dateFormat,
              currencySymbol: s.currencySymbol ?? existingSettings[0].currencySymbol,
              updatedAt: new Date(),
            })
            .where(eq(applicationSettings.id, existingSettings[0].id));
        }
      }

      // Restore employees
      const empIdByCode = new Map<string, { id: number; departmentId: number }>();
      for (const e of payload.data.employees) {
        const deptId = deptIdByCode.get(e.departmentCode) ?? fallbackDeptId;
        const [inserted] = await tx
          .insert(employees)
          .values({
            employeeCode: e.employeeCode,
            name: e.name,
            mobile: e.mobile || '',
            departmentId: deptId,
            joiningDate: e.joiningDate,
            address: e.address ?? null,
            status: e.status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
            archivedAt: e.archivedAt ? new Date(e.archivedAt) : null,
          })
          .returning();
        empIdByCode.set(inserted.employeeCode, {
          id: inserted.id,
          departmentId: inserted.departmentId,
        });
      }

      // Restore attendance
      const attIdByKey = new Map<string, number>();
      let restoredAttendance = 0;
      for (const a of payload.data.attendance) {
        const empInfo = empIdByCode.get(a.employeeCode);
        if (!empInfo) continue;
        const deptId =
          (a.departmentCode && deptIdByCode.get(a.departmentCode)) ||
          empInfo.departmentId;
        const [inserted] = await tx
          .insert(attendance)
          .values({
            employeeId: empInfo.id,
            departmentId: deptId,
            attendanceDate: a.attendanceDate,
            status: a.status,
            markedByUserId: restoredByUserId,
            notes: a.notes ?? null,
          })
          .onConflictDoUpdate({
            target: [attendance.employeeId, attendance.attendanceDate],
            set: { status: a.status, notes: a.notes ?? null },
          })
          .returning();
        attIdByKey.set(`${a.employeeCode}:${a.attendanceDate}`, inserted.id);
        restoredAttendance += 1;
      }

      // Restore incentive records preserving exact historical rates/amounts
      let restoredIncentives = 0;
      for (const inc of payload.data.incentiveRecords) {
        const empInfo = empIdByCode.get(inc.employeeCode);
        const attId = attIdByKey.get(`${inc.employeeCode}:${inc.incentiveDate}`);
        if (!empInfo || !attId) continue;
        const amt = Math.max(0, Math.floor(Number(inc.amount) || 0));
        const rate = Math.max(0, Math.floor(Number(inc.rateApplied ?? amt) || 0));
        await tx
          .insert(incentiveRecords)
          .values({
            employeeId: empInfo.id,
            attendanceId: attId,
            incentiveDate: inc.incentiveDate,
            amount: amt,
            rateApplied: rate,
          })
          .onConflictDoUpdate({
            target: [incentiveRecords.employeeId, incentiveRecords.incentiveDate],
            set: { amount: amt, rateApplied: rate },
          });
        restoredIncentives += 1;
      }

      return {
        employeesRestored: empIdByCode.size,
        attendanceRestored: restoredAttendance,
        incentivesRestored: restoredIncentives,
      };
    });
  } catch (error) {
    wrapDbError('restoreFullBackup', error);
  }
}

export async function getExportDataset(dataset: 'employees' | 'attendance' | 'incentives') {
  try {
    await ensureBaseConfig();
    if (dataset === 'employees') {
      return await db
        .select({
          employeeCode: employees.employeeCode,
          name: employees.name,
          department: departments.name,
          mobile: employees.mobile,
          joiningDate: employees.joiningDate,
          address: employees.address,
          status: employees.status,
        })
        .from(employees)
        .innerJoin(departments, eq(employees.departmentId, departments.id))
        .orderBy(asc(departments.displayOrder), asc(employees.employeeCode));
    }

    if (dataset === 'attendance') {
      return await db
        .select({
          date: attendance.attendanceDate,
          employeeCode: employees.employeeCode,
          employeeName: employees.name,
          department: departments.name,
          status: attendance.status,
          notes: attendance.notes,
        })
        .from(attendance)
        .innerJoin(employees, eq(attendance.employeeId, employees.id))
        .innerJoin(departments, eq(attendance.departmentId, departments.id))
        .orderBy(desc(attendance.attendanceDate), asc(employees.employeeCode));
    }

    return await db
      .select({
        date: incentiveRecords.incentiveDate,
        employeeCode: employees.employeeCode,
        employeeName: employees.name,
        department: departments.name,
        rateApplied: incentiveRecords.rateApplied,
        amount: incentiveRecords.amount,
      })
      .from(incentiveRecords)
      .innerJoin(employees, eq(incentiveRecords.employeeId, employees.id))
      .innerJoin(departments, eq(employees.departmentId, departments.id))
      .orderBy(desc(incentiveRecords.incentiveDate), asc(employees.employeeCode));
  } catch (error) {
    wrapDbError('getExportDataset', error);
  }
}
