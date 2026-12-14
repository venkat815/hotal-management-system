import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('admin'),
  isActive: boolean('is_active').notNull().default(true),
  resetTokenHash: text('reset_token_hash'),
  resetTokenExpiresAt: timestamp('reset_token_expires_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const departments = pgTable('departments', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  displayOrder: integer('display_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').notNull().unique(),
  name: text('name').notNull(),
  mobile: text('mobile').notNull(),
  departmentId: integer('department_id')
    .notNull()
    .references(() => departments.id),
  joiningDate: text('joining_date').notNull(), // YYYY-MM-DD
  address: text('address'),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | INACTIVE
  archivedAt: timestamp('archived_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id),
    departmentId: integer('department_id')
      .notNull()
      .references(() => departments.id),
    attendanceDate: text('attendance_date').notNull(), // YYYY-MM-DD
    status: text('status').notNull(), // PRESENT | LEAVE | ABSENT
    markedByUserId: integer('marked_by_user_id').references(() => users.id),
    notes: text('notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('attendance_employee_date_idx').on(
      table.employeeId,
      table.attendanceDate,
    ),
  ],
);

export const incentiveRecords = pgTable(
  'incentive_records',
  {
    id: serial('id').primaryKey(),
    employeeId: integer('employee_id')
      .notNull()
      .references(() => employees.id),
    attendanceId: integer('attendance_id')
      .notNull()
      .references(() => attendance.id, { onDelete: 'cascade' }),
    incentiveDate: text('incentive_date').notNull(), // YYYY-MM-DD
    amount: integer('amount').notNull().default(10),
    rateApplied: integer('rate_applied').notNull().default(10),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('incentive_employee_date_idx').on(
      table.employeeId,
      table.incentiveDate,
    ),
  ],
);

export const applicationSettings = pgTable('application_settings', {
  id: serial('id').primaryKey(),
  hotelName: text('hotel_name').notNull().default('HOTEL THAVASI'),
  hotelLogo: text('hotel_logo')
    .notNull()
    .default('/src/assets/images/hotel_thavasi_emblem_1797277740510.jpg'),
  dailyIncentiveAmount: integer('daily_incentive_amount').notNull().default(10),
  reportingYearStartMonth: integer('reporting_year_start_month')
    .notNull()
    .default(11),
  reportingYearEndMonth: integer('reporting_year_end_month')
    .notNull()
    .default(10),
  dateFormat: text('date_format').notNull().default('DD-MM-YYYY'),
  currencySymbol: text('currency_symbol').notNull().default('₹'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const departmentsRelations = relations(departments, ({ many }) => ({
  employees: many(employees),
  attendanceRecords: many(attendance),
}));

export const employeesRelations = relations(employees, ({ one, many }) => ({
  department: one(departments, {
    fields: [employees.departmentId],
    references: [departments.id],
  }),
  attendanceRecords: many(attendance),
  incentiveRecords: many(incentiveRecords),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  employee: one(employees, {
    fields: [attendance.employeeId],
    references: [employees.id],
  }),
  department: one(departments, {
    fields: [attendance.departmentId],
    references: [departments.id],
  }),
  markedBy: one(users, {
    fields: [attendance.markedByUserId],
    references: [users.id],
  }),
  incentiveRecord: one(incentiveRecords, {
    fields: [attendance.id],
    references: [incentiveRecords.attendanceId],
  }),
}));

export const incentiveRecordsRelations = relations(
  incentiveRecords,
  ({ one }) => ({
    employee: one(employees, {
      fields: [incentiveRecords.employeeId],
      references: [employees.id],
    }),
    attendanceRecord: one(attendance, {
      fields: [incentiveRecords.attendanceId],
      references: [attendance.id],
    }),
  }),
);
