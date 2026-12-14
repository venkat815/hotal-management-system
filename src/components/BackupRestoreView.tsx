import React, { useRef, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import { apiRequest, ApiError } from '../lib/api';
import { getTodayIsoDate, validateBackupPayload } from '../utils/attendanceLogic';
import { downloadJsonFile, exportToExcel } from '../utils/exporters';
import { ConfirmDialog } from './ConfirmDialog';

interface BackupRestoreViewProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
  onDataRestored: () => void;
}

interface ParsedBackupPreview {
  raw: Record<string, unknown>;
  exportedAt: string;
  departmentCount: number;
  employeeCount: number;
  attendanceCount: number;
  incentiveCount: number;
}

export const BackupRestoreView: React.FC<BackupRestoreViewProps> = ({
  onNotify,
  onDataRestored,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<ParsedBackupPreview | null>(
    null,
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const handleDownloadFullBackup = async () => {
    setDownloadingBackup(true);
    try {
      const backup = await apiRequest<Record<string, unknown>>('/api/backup/full');
      downloadJsonFile(
        backup,
        `Hotel_Thavasi_Full_Backup_${getTodayIsoDate()}.json`,
      );
      onNotify('success', 'Full database backup downloaded successfully.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to download backup.',
      );
    } finally {
      setDownloadingBackup(false);
    }
  };

  const handleExportDataset = async (
    dataset: 'employees' | 'attendance' | 'incentives',
  ) => {
    setExportingKey(dataset);
    try {
      const res = await apiRequest<{
        dataset: string;
        rows: Record<string, string | number | null>[];
      }>(`/api/backup/export/${dataset}`);
      const labelMap = {
        employees: 'Employees',
        attendance: 'Attendance',
        incentives: 'Incentive_Records',
      };
      await exportToExcel(
        [{ sheetName: labelMap[dataset], rows: res.rows }],
        `Hotel_Thavasi_${labelMap[dataset]}_${getTodayIsoDate()}.xlsx`,
      );
      onNotify('success', `Exported ${res.rows.length} ${dataset} record(s) to Excel.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : `Failed to export ${dataset}.`,
      );
    } finally {
      setExportingKey(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const check = validateBackupPayload(parsed);
      if (!check.valid) {
        onNotify('error', check.error || 'Invalid backup file.');
        return;
      }
      const data = parsed.data as {
        departments: unknown[];
        employees: unknown[];
        attendance: unknown[];
        incentiveRecords: unknown[];
      };
      setPendingRestore({
        raw: parsed,
        exportedAt:
          typeof parsed.exportedAt === 'string'
            ? new Date(parsed.exportedAt).toLocaleString('en-IN')
            : 'Unknown timestamp',
        departmentCount: data.departments.length,
        employeeCount: data.employees.length,
        attendanceCount: data.attendance.length,
        incentiveCount: data.incentiveRecords.length,
      });
      setConfirmOpen(true);
    } catch {
      onNotify('error', 'Could not parse backup file. Please upload a valid JSON backup.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      const res = await apiRequest<{
        message: string;
        summary: {
          employeesRestored: number;
          attendanceRestored: number;
          incentivesRestored: number;
        };
      }>('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify(pendingRestore.raw),
      });
      onNotify(
        'success',
        `Restored ${res.summary.employeesRestored} employees, ${res.summary.attendanceRestored} attendance entries, and ${res.summary.incentivesRestored} incentive records.`,
      );
      setConfirmOpen(false);
      setPendingRestore(null);
      onDataRestored();
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : 'Failed to restore backup.',
      );
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0B192C]">
          Database Backup &amp; Restore
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Download complete PostgreSQL snapshots, restore historical backups safely,
          or export individual Excel datasets for auditing.
        </p>
      </div>

      {/* Primary Backup & Restore Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="w-10 h-10 rounded-lg bg-[#0B192C] text-white flex items-center justify-center mb-4">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B192C]">
              Download Full Database Backup
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Creates a complete JSON snapshot containing all 7 departments,
              employees (including archived staff), historical daily attendance
              records, ₹10 incentive transactions with original rates, and hotel
              settings.
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={handleDownloadFullBackup}
              disabled={downloadingBackup}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B192C] rounded-lg hover:bg-[#13294B] disabled:opacity-60 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>
                {downloadingBackup
                  ? 'Preparing Backup...'
                  : 'Download Full Database Backup'}
              </span>
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#0B192C] flex items-center justify-center mb-4">
              <Upload className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg font-bold text-[#0B192C]">
              Restore Database Backup
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Upload a previously exported Hotel Thavasi JSON backup file. You will
              be shown the exact record summary and asked to confirm before
              restoring inside an atomic database transaction.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              aria-label="Upload backup JSON file"
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B192C] bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Select Backup File to Restore</span>
            </button>
          </div>
        </div>
      </div>

      {/* Individual Excel Exports */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="font-display text-base font-bold text-[#0B192C]">
            Individual Dataset Exports (Excel)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Download clean Excel spreadsheets for accounting, payroll review, or
            offline archiving.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Export Employee Data
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                All active &amp; archived staff with IDs, mobile numbers, departments,
                and joining dates.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExportDataset('employees')}
              disabled={exportingKey === 'employees'}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>
                {exportingKey === 'employees'
                  ? 'Exporting...'
                  : 'Export Employee Data'}
              </span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Export Attendance Data
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Complete chronological register of Present, Leave, and Absent records.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExportDataset('attendance')}
              disabled={exportingKey === 'attendance'}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>
                {exportingKey === 'attendance'
                  ? 'Exporting...'
                  : 'Export Attendance Data'}
              </span>
            </button>
          </div>

          <div className="border border-slate-200 rounded-lg p-4 flex flex-col justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B192C]">
                Export Incentive Data
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Every daily ₹10 incentive transaction linked to employee ID and date.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExportDataset('incentives')}
              disabled={exportingKey === 'incentives'}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B192C] bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>
                {exportingKey === 'incentives'
                  ? 'Exporting...'
                  : 'Export Incentive Data'}
              </span>
            </button>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Database Restore"
        description={
          pendingRestore
            ? `This will replace current employee, attendance, and incentive records with the backup exported on ${pendingRestore.exportedAt} (${pendingRestore.departmentCount} departments, ${pendingRestore.employeeCount} employees, ${pendingRestore.attendanceCount} attendance records, ${pendingRestore.incentiveCount} incentive records). Historical rates inside the backup will be preserved. Proceed?`
            : ''
        }
        confirmLabel="Restore Backup Now"
        tone="primary"
        busy={restoring}
        onCancel={() => {
          setConfirmOpen(false);
          setPendingRestore(null);
        }}
        onConfirm={handleConfirmRestore}
      />
    </div>
  );
};
